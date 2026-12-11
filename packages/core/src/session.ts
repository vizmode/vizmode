/**
 * A session: the beat log, the library versions it was written against,
 * params, and what viewers did. The scene is never stored, because it
 * is the fold of the log.
 */

import type {
  ParamMove,
  Audience,
  Beat,
  Confidence,
  Step,
  Folded,
  ImageTable,
  Issue,
  Library,
  Line,
  ParamDef,
  PlayMode,
  Scene,
  SceneNode,
  Schedule,
} from "@vizmode/scene/fold";
// Types only: the session folds and schedules here, and leaves drawing
// to its engine, so that it loads without the evaluator.
import type { Frame, Player } from "@vizmode/scene";
import {
  BeatError,
  EMPTY_SCENE,
  Timeline,
  audienceSettings,
  captionOf,
  derivedRefusal,
  describeStep,
  isClock,
  isDerived,
  isSay,
  paramValue,
  findBeatWord,
  foldBeat,
  formatIssue,
  isComponentName,
  isDataName,
  isModuleName,
  moduleImports,
  splitPart,
  suggest,
  timingFromAlignment,
} from "@vizmode/scene/fold";
import { checkBeatShape } from "./beat-shape.ts";
import type { CategoryId } from "./categories.ts";
import type { StoryVideo, VideoOptions } from "./video.ts";
import { CATEGORY_IDS, isCategoryId } from "./categories.ts";
import type { StoryName, StoryNameField } from "./naming.ts";
import { nameProblems, withoutControls } from "./naming.ts";
import type {
  DrawJob,
  DrawTile,
  Drawing,
  Engine,
  JobChapter,
  Libraries,
} from "./jobs.ts";
import { ASSET_HREF, sheetColumns } from "./jobs.ts";
import type { Region } from "./region.ts";
import { regionProblem } from "./region.ts";
import type { TurnTimes } from "./order.ts";
import type {
  Alignment,
  Host,
  SessionStore,
  Pronunciation,
  Speech,
  SpeechGrant,
  Unnarrated,
  ViewerVoice,
} from "./host.ts";
import { voiceRetryDelay } from "./retry.ts";
import { speechCharacters } from "./speech.ts";
import type { Voice, VoiceCatalog } from "./voices.ts";
import { VOICES, inVoice, resolveVoice, voiceCacheName } from "./voices.ts";
import type { VoiceFailure, VoiceStep } from "./voicing.ts";
import { voiceFailure, voiceLines } from "./voicing.ts";
import { compileLibrary, resolveEdits, sourceHash } from "./library.ts";
import {
  DATA_TYPE,
  dataEntry,
  dataGiven,
  dataHash,
  dataKey,
  dataKeys,
  dataNameOf,
  dataNameProblem,
  dataOf,
  dataPathProblem,
  dataSizeProblem,
  runnable,
  servedVersion,
  sizeLabel,
} from "./data.ts";
import { beatText, editBeat, resolvePatch } from "./patch.ts";
import {
  captionAlignment,
  numbersReadByVoice,
  spokenForm,
  withLexicon,
  writtenOf,
} from "./pronounce.ts";
import type { SourceEntry, Sources } from "./sources.ts";
import {
  sourceLabel,
  unknownSources,
  withConfidence,
  withSources,
} from "./sources.ts";
import { audienceAdvice } from "./audience.ts";
import type { ForkOrigin } from "./fork.ts";
import { originLabel } from "./fork.ts";
import type { ImageEntry, ImageType } from "./images.ts";
import {
  MAX_IMAGE_FETCHES,
  acceptImage,
  addressKind,
  dataImageName,
  dataUrlBytes,
  fileAddressProblem,
  fileImageName,
  imageContentBytes,
  imageKey,
  imageNameProblem,
  imageSrcs,
  imageTable,
  imageUrls,
  isImageUrl,
  pictureError,
  pictureHow,
  pictureReach,
  renameSrcs,
} from "./images.ts";
import type { Entries } from "./snapshot.ts";
import {
  UNREADABLE,
  changedLines,
  counted,
  entryChanges,
  readoutPart,
  unreadParts,
} from "./snapshot.ts";
import {
  Undrawn,
  faultLine,
  recordFault,
  undrawn,
  workLimitOf,
} from "./faults.ts";
import type { SeriesDone, SeriesPlan, SeriesWeighed } from "./series.ts";
import { applySeries, planSeries, seriesAsk, seriesLine } from "./series.ts";
import { base64 } from "./story.ts";
import { storyTimeline } from "./timeline.ts";

/** One narration line of a committed beat, and its audio once spoken. */
export interface LineEntry {
  readonly id: string;
  /** The line as captioned. */
  readonly text: string;
  /**
   * The line as its say writes it, with `<say>` pronunciation markup,
   * only when it has some (scene's say.ts): what the voice is sent is
   * made from it (pronounce.ts).
   */
  readonly say?: string;
  /** Asset key of the line's audio, once speech has been generated. */
  audio?: string;
  alignment?: Alignment;
  /**
   * Why the line has no narration, once that is known (host.ts's
   * Unnarrated); gone once it is voiced. A line without audio or a
   * reason was committed before reasons were kept, or is being voiced.
   */
  unnarrated?: Unnarrated;
  /**
   * The voice that made the audio, by our key (voices.ts), and the model
   * it spoke with: set with the audio, and gone with it. Audio from
   * before lines recorded these was made by LEGACY_VOICE (voiceOfLine).
   */
  voice?: string;
  model?: string;
}

export interface BeatEntry {
  /**
   * `b1`, `b2`, … in commit order. A replaced beat keeps its id, and a
   * beat committed after the latest was removed takes the removed one's.
   */
  readonly id: string;
  readonly beat: Beat;
  /** The library version the beat renders with. */
  readonly library: number;
  /** The name of the scene the beat ends in. */
  readonly scene: string;
  /**
   * When this version of the beat was committed. A replacement takes
   * the time it was made, which tells viewers the versions apart and
   * dates what the user did as before or after it.
   */
  readonly committed: string;
  readonly lines: LineEntry[];
  /**
   * The pictures the session held when this version of the beat was
   * committed, by the name or URL each was added under, so a view has
   * what its Image nodes show. Absent when it held none.
   */
  readonly images?: ImageTable;
  /**
   * The story's sources when this version of the beat was committed,
   * so a view can name what its lines and nodes cite. Absent when it
   * had none.
   */
  readonly sources?: Sources;
  /**
   * Whether the story closes on a card of every source it cites, as it
   * stands: a change restamps every beat, as one of audience does.
   */
  readonly sourcesCard?: true;
  /**
   * Who the story is told to, which paces its narration; the story's
   * as it stands, absent for a general audience. A change of audience
   * restamps every beat, so all of a story is told one way.
   */
  readonly audience?: Audience;
  /**
   * The standard components the beat's scene uses and the props it gives
   * each, as the build that committed it knows them. A view of an older
   * build that lacks one can't draw the beat as committed, and says so.
   * Absent from beats committed before it was kept.
   */
  readonly standardProps?: Readonly<Record<string, readonly string[]>>;
  /**
   * The reply this version of the beat was committed in, counted from
   * 0 in the order `scene_show` opened them (SessionRecord.replies).
   * Absent when no reply had been opened, as where views don't render.
   */
  readonly reply?: number;
}

/** A change to the beats other than a beat appended. */
export interface EditEntry {
  readonly beat: string;
  readonly kind: "replace" | "remove";
  readonly at: string;
}

/**
 * An immutable library version: every session component's source and
 * compiled code.
 */
export interface LibraryVersion {
  readonly version: number;
  readonly sources: Readonly<Record<string, string>>;
  readonly compiled: Readonly<Record<string, string>>;
}

/** Something a viewer did, reported to Claude at its next turn. */
export interface ViewerEvent {
  readonly kind:
    | "param"
    | "click"
    | "play"
    | "ended"
    | "open"
    | "feedback"
    | "pause"
    | "seek"
    | "replay"
    | "error"
    | "prefs"
    | "transport";
  /** The beat the viewer was showing. */
  readonly beat: string;
  readonly at: string;
  readonly param?: string;
  readonly value?: number | boolean;
  readonly node?: string;
  /** On a click that sounded: the notes, "E4" or "C4+E4+G4". */
  readonly notes?: string;
  /** An error's message, or why a play was silent. */
  readonly message?: string;
  /**
   * On a play: whether its narration started sounding. Absent when it
   * had none to play, as in a session without speech.
   */
  readonly sound?: "on" | "off";
  /** On "prefs": the viewer settings the person just chose. */
  readonly captionsOn?: boolean;
  readonly muted?: boolean;
  /** On "open": the reply whose view opened, for a view of a reply. */
  readonly reply?: number;
  /**
   * On "transport": where the user is, `t` seconds into `beat` or at
   * its `end` ("" before the first beat), what they last asked for, and
   * the view that said so, so the conversation's next view opens there.
   */
  readonly t?: number;
  readonly end?: boolean;
  readonly intent?: "play" | "pause";
  readonly view?: string;
}

/** The user's place and intent, as a view last shared them (ViewerEvent "transport"). */
export interface SharedTransport {
  readonly beat: string;
  readonly t: number;
  readonly end: boolean;
  readonly intent: "play" | "pause";
  readonly view: string;
  readonly at: string;
}

/**
 * The latest place and intent a view shared, while its beat still
 * exists, for a view that opens to start where the user was.
 */
export function sharedTransport(
  events: readonly ViewerEvent[],
  beats: readonly BeatEntry[],
): SharedTransport | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.kind !== "transport" || e.intent === undefined) {
      continue;
    }
    if (e.beat !== "" && !beats.some((b) => b.id === e.beat)) {
      return undefined;
    }
    return {
      beat: e.beat,
      t: e.t ?? 0,
      end: e.end ?? true,
      intent: e.intent,
      view: e.view ?? "",
      at: e.at,
    };
  }
  return undefined;
}

export interface SessionRecord {
  readonly id: string;
  readonly created: string;
  beats: BeatEntry[];
  libraries: LibraryVersion[];
  /** How many events of the session's event log Claude has already been shown. */
  eventsSeen: number;
  /** The story's name, the title of its page, and what it explains. */
  title?: string;
  description?: string;
  /**
   * Which of the title and description the person set (rename), which
   * the model's "story" never changes afterward, as a category the
   * person chose stays theirs. Absent until they set one.
   */
  named?: StoryNameField[];
  /** The moment that stands for the story, as in a gallery. */
  poster?: { readonly beat: string; readonly at?: string };
  /** Beats replaced or removed, oldest first; absent in older records. */
  edits?: EditEntry[];
  /**
   * The replies that showed the scene in the conversation, one for each
   * `scene_show`, in order: the index the next beat would take when it
   * was called. Each reply's view plays the beats tagged with its number
   * (BeatEntry.reply). Never cleared, so that a reset can't hand a later
   * reply's beats to an earlier reply's view. Absent in older records.
   */
  replies?: number[];
  /**
   * The pictures the session holds, by the name or URL each was added
   * under; see images.ts. Never removed, since a beat may show one.
   */
  images?: Record<string, ImageEntry>;
  /**
   * How the narration says words it would guess at, for the whole
   * story: a word or phrase as written, to its spoken form. Captions
   * show the words as written; see pronounce.ts.
   */
  pronounce?: Record<string, string>;
  /**
   * Where the story's claims come from, by the id lines and nodes cite
   * them by, for the whole story; see sources.ts.
   */
  sources?: Record<string, SourceEntry>;
  /**
   * How sure a citation is where a line or node says nothing of it;
   * absent for "reported", which such a citation means anyway.
   */
  confidence?: Confidence;
  /** Whether the story closes on a card of its sources; see BeatEntry. */
  sourcesCard?: boolean;
  /** Who the story is told to; absent for a general audience. */
  audience?: Audience;
  /**
   * The voice the story is told in, by our key (voices.ts); absent for
   * the catalog's default. Set only by Session.setStoryVoice, so far.
   */
  voice?: string;
  /**
   * The gallery shelf the story belongs on (categories.ts), and who
   * chose it: the model, with "story": {"category"} on a beat, or the
   * person, whose choice the model never changes. Absent until either
   * sets one.
   */
  category?: StoryCategory;
  /**
   * The story this one was forked from, when it began as a copy of a
   * shared or published one (fork.ts); absent for a story begun here.
   */
  forkedFrom?: ForkOrigin;
}

/** A story's category, and who chose it. */
export interface StoryCategory {
  readonly id: CategoryId;
  readonly by: "model" | "person";
}

/** The audience a beat's "story" names, if it names one. */
function audienceOf(input: unknown): Audience | undefined {
  return (input as { story?: { audience?: Audience } }).story?.audience;
}

/** The confidence a beat's "story" gives citations that say none, if any. */
function confidenceOf(input: unknown): Confidence | undefined {
  return (input as { story?: { confidence?: Confidence } }).story?.confidence;
}

/** The changes a beat's "story" makes to the story's sources. */
function sourceChanges(
  input: unknown,
): Readonly<Record<string, SourceEntry | null>> {
  const sources = (
    input as { story?: { sources?: Record<string, SourceEntry | null> } }
  ).story?.sources;
  return sources ?? {};
}

/**
 * The events about the version of each beat there is now. Plays of a
 * beat from before it was replaced, or of a removed beat whose id a
 * later commit took, were of something no longer there.
 */
function ofCurrentBeats(
  events: readonly ViewerEvent[],
  beats: readonly BeatEntry[],
): ViewerEvent[] {
  const since = new Map(beats.map((b) => [b.id, b.committed]));
  return events.filter((e) => {
    const committed = since.get(e.beat);
    return committed !== undefined && e.at >= committed;
  });
}

/** When each beat last started and finished playing in any view. */
export function playbackTimes(
  events: readonly ViewerEvent[],
  beats: readonly BeatEntry[],
): Record<string, TurnTimes> {
  const out: Record<string, TurnTimes> = {};
  for (const e of ofCurrentBeats(events, beats)) {
    const key =
      e.kind === "play"
        ? "played"
        : e.kind === "ended"
          ? "ended"
          : e.kind === "open"
            ? "opened"
            : null;
    if (key !== null) {
      out[e.beat] = { ...out[e.beat], [key]: e.at };
    }
  }
  return out;
}

/**
 * The replies the session has opened (SessionRecord.replies), each with
 * when its view last appeared, so the view of the next reply can wait
 * for it to play.
 */
export function replyViews(
  events: readonly ViewerEvent[],
  replies: readonly number[] | undefined,
): { first: number; opened?: string }[] {
  const opened = new Map<number, string>();
  for (const e of events) {
    if (e.kind === "open" && e.reply !== undefined) {
      opened.set(e.reply, e.at);
    }
  }
  return (replies ?? []).map((first, k) => {
    const at = opened.get(k);
    return at === undefined ? { first } : { first, opened: at };
  });
}

/**
 * Beats a viewer has played, so a reload never plays their narration
 * again by itself.
 */
export function playedBeats(
  events: readonly ViewerEvent[],
  beats: readonly BeatEntry[],
): string[] {
  return [
    ...new Set(
      ofCurrentBeats(events, beats)
        .filter((e) => e.kind === "play")
        .map((e) => e.beat),
    ),
  ];
}

/**
 * A short digest of the beats and how much of their narration has
 * arrived. It changes whenever a viewer has something to catch up on:
 * a beat committed, replaced or removed, or a line's audio made. A view
 * with no socket asks for it to learn whether to fetch the state.
 */
export function beatsStamp(beats: readonly BeatEntry[]): string {
  const text = beats
    .map((b) => {
      const spoken = b.lines.filter((l) => l.audio !== undefined).length;
      return `${b.id}@${b.committed}#${b.library}:${spoken}`;
    })
    .join(",");
  // FNV-1a: enough to tell two states apart without carrying either.
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  }
  return `${beats.length}-${(h >>> 0).toString(16)}`;
}

/** What the core sends to viewers. */
export type ViewerMessage =
  | {
      /** Viewer settings changed in some view: every view takes them. */
      readonly type: "prefs";
      readonly captionsOn: boolean;
      readonly muted: boolean;
    }
  | {
      readonly type: "beat";
      readonly entry: BeatEntry;
      readonly library: LibraryVersion;
    }
  | {
      readonly type: "line";
      readonly beat: string;
      readonly line: string;
      readonly audio: string;
      readonly alignment: Alignment;
    }
  | {
      /**
       * A beat replaced in place, and any later beat whose library
       * version changed with it, with the versions they render with.
       */
      readonly type: "replace";
      readonly entries: readonly BeatEntry[];
      readonly libraries: readonly LibraryVersion[];
    }
  | { readonly type: "remove"; readonly beat: string }
  | { readonly type: "reset" }
  | {
      readonly type: "story";
      readonly title?: string;
      readonly description?: string;
    }
  | {
      /**
       * The owner's voice minutes, and what of the story waits on them,
       * changed (Session.voice); null where nothing is to be said.
       */
      readonly type: "voice";
      readonly voice: ViewerVoice | null;
    }
  | {
      /**
       * The lines whose voice is on its way, as `beat/line`, changed
       * (Session.speaking). Told before the beat whose lines they are.
       */
      readonly type: "speaking";
      readonly lines: readonly string[];
    };

/**
 * A message as a server that numbers them sends it (host-local's
 * SocketChannel). `seq` counts the messages its channel has sent, and
 * the session's state says the count it holds the messages up to: so a
 * view drops a message its state already holds, and catches up when it
 * finds it missed one (#210). Every message tells of a change the state
 * holds once the message is sent. Absent where a source numbers none.
 */
export type NumberedMessage = ViewerMessage & { readonly seq?: number };

/**
 * What a draft was checked against: the beats as they stood when it
 * was drafted or revised, which calls sent together may have changed
 * under it.
 */
export interface DraftBasis {
  /** The beat it would follow; null when it would be the first. */
  readonly after: string | null;
  /** The beat it would replace, when it replaces one. */
  readonly replacing?: string;
  /**
   * The latest beat submitted was rejected, with none committed since,
   * so what it would have added is not in the scene checked.
   */
  readonly lastRejected?: true;
}

/**
 * A beat the user cannot see yet: scene_beat with `"draft": true`
 * checks it and keeps it under an id, `"draft": "<id>"` with "edits"
 * revises it in place, and `"commit": "<id>"` publishes exactly it
 * (#209). Its components travel with it: its library holds every one
 * it sets, as whole sources, and nothing else in the story takes them
 * until it commits. It holds the story as it stood when it was last
 * checked, so a commit after the story changed checks it again. A story
 * keeps its latest DRAFTS_KEPT, in its store, so a draft outlives the
 * server's restart and the hosted object's eviction.
 */
export interface Draft {
  /**
   * What its answer calls it, such as "d3f9a2b": random, so that an id
   * from another story or a forgotten draft never names another.
   */
  readonly id: string;
  /**
   * The beat as drafted: a patch resolved to the whole beat, without
   * what a draft only draws ("sweep", "at", "parts"), its library's
   * edits applied, and without the carried components it did not name,
   * which a commit takes as it finds them.
   */
  readonly beat: Readonly<Record<string, unknown>>;
  /** Whether it would commit as the story stood when it was checked. */
  readonly ok: boolean;
  /** Each committed beat when it was checked, as `b3@<when committed>`. */
  readonly beats: readonly string[];
  /** The warnings it had then, which its commit may not add to. */
  readonly warnings: readonly string[];
  /** The beat it was committed as, once it was. */
  readonly committed?: string;
}

/** A beat committed or drawn from a draft: which, and how it changed. */
export interface FromDraft {
  /** The draft's id. */
  readonly id: string;
  /** How many edits this call made to it. */
  readonly edits: number;
  /** Its first line of narration, as it now says it; absent if none. */
  readonly line?: string;
  /**
   * What changed in the story since it was last checked, in words
   * ("b3 was committed"), when anything did: it was checked again.
   */
  readonly since?: string;
  /** This call's edits did not apply, so the draft is as it was. */
  readonly unchanged?: true;
}

/** How many drafts a story keeps, the oldest going first. */
export const DRAFTS_KEPT = 8;

/**
 * What only a draft's answer draws, refused anywhere else: a commit
 * draws no picture.
 */
export const DRAFT_ONLY = ["sweep", "at", "parts", "large", "region"] as const;

export type DraftResult = (
  | {
      readonly ok: true;
      readonly warnings: readonly string[];
      readonly png: Uint8Array;
      /** For a sweep, each picture's param values, in the sheet's order. */
      readonly sweep?: readonly string[];
      /**
       * For pictures at words, each moment the sheet shows, in its
       * order: the words asked for, then the end.
       */
      readonly moments?: readonly string[];
      /** For pictures at words, each one's label as written under it. */
      readonly labels?: readonly string[];
      /** The parts asked for, listed where the beat ends. */
      readonly parts?: string;
      /**
       * What it tells beside its warnings, and never counts with them:
       * the pictures from files or data it stored under a name, where
       * an anchor said twice in its line bound, and what it was asked
       * to draw and could not, which the picture leaves out.
       */
      readonly notes?: readonly string[];
      /**
       * The lines the voice would say otherwise than they read, as it
       * would say them, by the story's lexicon.
       */
      readonly spoken?: readonly string[];
    }
  | {
      readonly ok: false;
      readonly errors: readonly string[];
      readonly warnings: readonly string[];
      /** VizMode failed, not the beat: `errors` says so in words. */
      readonly fault?: true;
      /** What it was asked to draw and could not, said apart. */
      readonly notes?: readonly string[];
    }
) & {
  /** What it was checked against, once its beat could be read. */
  readonly basis?: DraftBasis;
  /**
   * The draft it is: kept new, or revised in place. Absent when nothing
   * was kept, as when a new draft's edits did not apply.
   */
  readonly draft?: FromDraft;
} & Behind;

/**
 * How many scene_beat calls sent beside one arrived while it waited or
 * ran, and run after it, so its answer can say it tells the story as it
 * was before them: in a batch, calls run in an order the author cannot
 * see.
 */
export interface Behind {
  readonly behind?: number;
}

export type SubmitResult = (
  | {
      readonly ok: true;
      readonly beat: string;
      readonly warnings: readonly string[];
      readonly snapshot: string;
      /** Present when the beat replaced a committed one. */
      readonly replaced?: {
        /** The beats after it, checked again against it. */
        readonly later: readonly string[];
        /** Whether its component changes carry on into them. */
        readonly carried: boolean;
        /** Every beat of the story now, in order. */
        readonly beats?: readonly string[];
      };
      /** Components it took, unnamed, as scene_new carried them. */
      readonly carried?: readonly string[];
      /** What `"from": "start"` brought from each component's first use. */
      readonly reach?: Reach;
      /** What failed after it committed (AfterCommit), which it did. */
      readonly faults?: readonly string[];
      /** Present when it was a draft's beat (`"commit"`). */
      readonly draft?: FromDraft;
      /**
       * What it did besides, for the model: the pictures from files or
       * data it stored under a name, and what its "story": {"series"}
       * did, a series made, joined or left (applySeries).
       */
      readonly notes?: readonly string[];
    }
  | {
      readonly ok: false;
      readonly errors: readonly string[];
      readonly warnings: readonly string[];
      /** VizMode failed, not the beat: `errors` says so in words. */
      readonly fault?: true;
      /**
       * The draft a refused commit named, as it now stands: revised by
       * this call's edits when they applied, else as it was.
       */
      readonly draft?: FromDraft;
    }
) &
  Behind;

/** What scene_picture's store came to (Session.storePicture). */
export type StoredPicture =
  | {
      readonly ok: true;
      readonly name: string;
      readonly entry: ImageEntry;
      /** The story held this picture under this name already. */
      readonly held: boolean;
      /** The name held another picture, which no beat showed. */
      readonly replaced: boolean;
    }
  | { readonly ok: false; readonly error: string };

export type RemoveResult =
  | {
      readonly ok: true;
      readonly beat: string;
      readonly snapshot: string;
      /** What failed after it was removed (AfterCommit), which it was. */
      readonly faults?: readonly string[];
    }
  | {
      readonly ok: false;
      readonly errors: readonly string[];
      /** VizMode failed, not the request: `errors` says so in words. */
      readonly fault?: true;
    };

/** What failed after a reset, which was made and stored. */
export interface ResetResult {
  readonly faults: readonly string[];
}

/**
 * What can fail after a change is stored, which must never undo what
 * the store says: each, as the model is told it failed, beside the
 * change it reads as done. The readout's own parts say themselves
 * (snapshot.ts's UNREADABLE). The names are what the host's `faults`
 * makes fail on purpose, for the tests.
 */
export const AFTER_COMMIT = {
  broadcast: "telling the open viewers, which show it once reloaded",
  speech: "starting its narration, so it plays with captions for now",
  "clear events":
    "clearing the viewer's events, which the readout may list again",
  answer: "finishing its answer, so any warnings about it are missing",
  series:
    'doing what its "story": {"series"} asked; the readout says which series the story is in now',
} as const;

/**
 * Param values a picture is drawn with in place of the scene's own, as
 * a user's slider, toggle or orbit would set them. Nothing is stored.
 * They arrive unchecked, as a model wrote them, and are checked against
 * the scene's params, so a wrong value gets an error naming the param
 * rather than a schema validator's.
 */
export type ParamValues = Readonly<Record<string, unknown>>;

export interface FrameOptions {
  /** A committed beat; the latest by default. */
  readonly beat?: string;
  /** The state after this step, counted from 1. */
  readonly step?: number;
  /**
   * The moment a word of the beat's narration begins, in a step's
   * grammar (`spiral`, `spiral#2`, `l2:spiral`), or `start` or `end`.
   */
  readonly at?: string;
  readonly params?: ParamValues;
  /**
   * Draws the moment once for every combination of these values, as a
   * contact sheet, as a draft's sweep does: {"k": [3, 7, 12]}.
   */
  readonly sweep?: unknown;
  /** In pixels. */
  readonly width?: number;
  /** A sheet's tiles to a row; by default as many as fit its count. */
  readonly columns?: number;
  /**
   * Only this part of the picture, [x0, y0, x1, y1] in the frame's
   * units as drawn (16 by 9, 0,0 its middle, y up), enlarged to the
   * picture's width; of a sweep, of each tile.
   */
  readonly region?: Region;
  /**
   * Nodes whose keyed elements, parts and anchors to list, as the
   * picture shows them (the first picture of a sweep).
   */
  readonly parts?: readonly string[];
  /**
   * Draws the moment as the viewer's light theme shows it, on white, as
   * a light page's poster is. Not for a sweep, whose sheet is dark.
   */
  readonly light?: boolean;
}

/** A picture of one moment, and which moment it is. */
export interface Still {
  readonly png: Uint8Array;
  /** `b1 after step 5 of 9 (camera)`, `b1 at "two" (2.31 s of 8.40 s)`. */
  readonly label: string;
  /** The parts asked for, listed as the picture shows them. */
  readonly parts?: string;
}

/**
 * How a draft's pictures are drawn: their width, a sheet's columns, and
 * a region, of the single picture or of each tile of a sheet.
 */
export interface PictureOptions {
  readonly width?: number;
  readonly columns?: number;
  readonly region?: Region;
}

export interface FilmOptions {
  /** A committed beat; the latest by default. */
  readonly beat?: string;
  /** How many frames, spread evenly from `from` to `to`. Defaults to 8. */
  readonly frames?: number;
  /** One frame every 1/fps seconds instead, the CLI's way. */
  readonly fps?: number;
  /** Where the film begins: a word as in {@link FrameOptions.at}. */
  readonly from?: string;
  /** Where it ends: a word, or the beat's end by default. */
  readonly to?: string;
  /** Alone by default; in sequence, a scene cut into the beat is filmed too. */
  readonly mode?: PlayMode;
  readonly columns?: number;
  /** The sheet's width in pixels. */
  readonly width?: number;
  readonly params?: ParamValues;
  /** Draws each frame as the viewer's light theme shows it, on white. */
  readonly light?: boolean;
}

export interface Film {
  readonly png: Uint8Array;
  readonly beat: string;
  readonly mode: PlayMode;
  /** How long the beat plays, in seconds. */
  readonly duration: number;
  /** The moment of each frame, in seconds into the beat. */
  readonly times: readonly number[];
  /** Whether every line's timing came from its narration audio. */
  readonly spoken: boolean;
  /**
   * When the film was told no "from" and the beat opens on an empty
   * frame, the moment its first frame is taken instead of 0: a third of
   * the way into the first entrance, where it shows.
   */
  readonly opens?: number;
}

/**
 * How far the estimate of a line's length is off, measured over 935
 * voiced lines of local stories (notebooks/authoring.md, 2026-12-08,
 * night): the real line runs from 6% shorter to 30% longer, 1.07 times
 * as long at the median, so a word late in a long line lands up to
 * about 2 s later once voiced.
 */
export const ESTIMATE_ERROR =
  "an estimated line runs from about a twentieth longer to about a quarter shorter than the voiced one, so a word late in a long line can come up to about 2 s early";

/** The frames a film takes when not told. */
const FILM_FRAMES = 8;

/** The least time between voicing again lines whose speech failed. */
const REVOICE_MS = 30_000;

/**
 * Which of a beat's lines without audio its speech is for (`only`; all,
 * as at its commit, without it), and whether the owner asked for it
 * (SpeechMeter.admit).
 */
interface SpeakAsk {
  readonly only?: (line: LineEntry) => boolean;
  readonly asked?: boolean;
}

/** How much speech made but not stored a session keeps to store later. */
const MADE_KEPT = 32;

/**
 * How long a line's speech may take before the readout says it is
 * still being voiced: a line lands in about a second (foundations.md),
 * so one taking this long is waiting its turn or being retried.
 */
const SLOW_SPEECH_MS = 3000;

/**
 * Rounds of answering a fold's questions before giving up: each round
 * answers every question the fold reached, so a fold needs a round for
 * each question that depends on the answer to another.
 */
const FOLD_ROUNDS = 32;

export class Session {
  /** Pictures as data: URLs by asset key, read once; see imageHrefs. */
  readonly #hrefs = new Map<string, string>();
  /**
   * The JSON of the story's data by the key it is stored under
   * (data.ts), read from the store when the session opens and kept as
   * data is taken in, so that whatever runs components has it at once.
   */
  readonly #json = new Map<string, string>();
  readonly host: Host;
  readonly record: SessionRecord;
  readonly #libraries = new Map<number, Library>();
  readonly #speech = new Map<string, Promise<void>>();
  /** Speech being admitted by the host's meter, which a readout waits for. */
  readonly #admitting = new Set<Promise<void>>();
  /**
   * Lines whose speech failed, by `beat/line`, until they are voiced:
   * what the readout says of them, and whether they are tried again.
   */
  readonly #unvoiced = new Map<string, VoiceFailure>();
  /**
   * Beats whose lines were voiced since the last readout, so their words
   * are timed by the audio now, not the estimate: said once (#snapshot).
   */
  readonly #retimed = new Set<string>();
  /**
   * Speech made but not stored, by its key, when storing it failed: the
   * next try stores it without asking for it again, so a line is never
   * paid for twice. Kept in memory only, and only the latest few.
   */
  readonly #made = new Map<string, Speech>();
  /** When lines began failing to be voiced for reasons that may pass. */
  #failingSince: number | undefined;
  /** The session's own timer to voice them again, without voiceLater. */
  #voiceTimer: ReturnType<typeof setTimeout> | undefined;
  /** When lines whose speech failed were last voiced again. */
  #revoicedAt = 0;
  /**
   * Lines that lost their audio to a change in how they are said (the
   * lexicon, or the audience's pace), to be voiced again with the beat
   * that changed it: voiced on their own, as a new beat's lines are.
   */
  readonly #owed = new WeakSet<LineEntry>();
  /**
   * The owner's request to narrate the story (narrateStory), while it is
   * under way: the lines it asked for, by `beat/line`, less those
   * settled since, and how many it asked for.
   */
  #request:
    | {
        readonly keys: Set<string>;
        readonly total: number;
        done: Promise<void>;
      }
    | undefined;
  /**
   * The voice state viewers were last told, as JSON (#tellVoice): none
   * to begin with, so a host that meters nothing never says any.
   */
  #voiceTold = "null";
  /** What the log was told of a voice the catalog lacks, so it is told once. */
  readonly #voiceNoted = new Set<string>();
  /** Lines whose speech is being made now, by `beat/line`, and since when. */
  readonly #inFlight = new Map<string, number>();
  /**
   * Lines whose voice is on its way, by `beat/line`: from the moment
   * their beat's speech starts until each is stored, fails or is held
   * back. Counted, since a beat removed while it is voiced, and the
   * beat committed after it under the same id, may both be voicing a
   * line by the same name.
   */
  readonly #speaking = new Map<string, number>();
  /** The lines viewers were last told are on their way, as JSON. */
  #speakingTold = "[]";
  /**
   * Lines of a beat being committed, on their way from the moment the
   * beat enters the record until its speech takes them (#speak).
   */
  readonly #claims = new WeakMap<BeatEntry, Set<string>>();
  /** Where drafts and pictures are evaluated; see engine.ts. */
  readonly #engine: Engine;
  /**
   * Components and modules scene_new carried in from another story
   * (carry), whole, until a beat commits them: the next draft or beat
   * takes each one it does not name (#keep).
   */
  #carried: Record<string, string> = {};
  /**
   * New components a beat sent that were not kept, because it was
   * refused: neither committed nor carried, so a later beat that uses
   * one without its source finds it unknown, and is told why. Kept in
   * memory only, as a hint.
   */
  #unkept = new Set<string>();
  /**
   * While a beat sent with `"from": "start"` is planned: the committed
   * beats as the change leaves them, for the beat to go on after, as
   * `count` beats, ending in `scene`, drawn with version `base`.
   */
  #ahead:
    | { readonly count: number; readonly scene: Scene; readonly base: number }
    | undefined;
  #queue: Promise<unknown> = Promise.resolve();
  /** The story's drafts, oldest first; see Draft. */
  #drafts: Draft[] = [];
  /**
   * The draft whose commit is in hand, which the readout its commit
   * returns no longer lists (draftsLine).
   */
  #committing: string | undefined;
  /** The calls that arrived and wait their turn (Behind). */
  readonly #waiting = new Set<object>();
  /**
   * Refused commits of a draft that held for warnings it did not show,
   * whose draft is kept as passing (#refusedCommit).
   */
  readonly #heldBack = new WeakSet<object>();
  /** The latest beat submitted was rejected, and none committed since. */
  #lastRejected = false;
  /**
   * The beat the change in hand has stored, once it has: from then on,
   * whatever fails, the answer says it is stored (submit, remove).
   */
  #landed: string | undefined;
  /**
   * The story as the change in hand found it (submit, remove), which its
   * readout lists what changed against (#179).
   */
  #before: Before | undefined;
  /**
   * What the beat in hand's "story": {"series"} will do once it is
   * stored, weighed before (planSeries), and what doing it came to.
   */
  #seriesPlan: SeriesPlan | undefined;
  #seriesDone: SeriesDone | undefined;

  private constructor(host: Host, record: SessionRecord) {
    this.host = host;
    this.record = record;
    this.#engine = host.engine;
  }

  static async open(id: string, host: Host): Promise<Session> {
    const record = (await host.store.load()) ?? {
      id,
      created: new Date().toISOString(),
      beats: [],
      libraries: [],
      eventsSeen: 0,
    };
    const session = new Session(host, record);
    session.#carried = { ...(await host.store.loadCarried?.()) };
    session.#drafts = [...((await host.store.loadDrafts?.()) ?? [])];
    await session.#loadData();
    await session.#prepare();
    return session;
  }

  /**
   * Reads the JSON of every data key the story's versions, drafts and
   * carried entries name, so components that import it can run.
   */
  async #loadData(): Promise<void> {
    const keys = new Set(dataKeys(this.record.libraries));
    const entries = [
      ...Object.entries(this.#carried),
      ...this.#drafts.flatMap((d) =>
        isPlainObject(d.beat.library) ? Object.entries(d.beat.library) : [],
      ),
    ];
    for (const [name, key] of entries) {
      if (isDataName(name) && typeof key === "string") {
        keys.add(key);
      }
    }
    for (const key of keys) {
      await this.#readData(key);
    }
  }

  /** Whether the JSON stored under a key is to hand, read if need be. */
  async #readData(key: string): Promise<boolean> {
    if (this.#json.has(key)) {
      return true;
    }
    const asset = await this.host.store.getAsset(key);
    if (asset === null) {
      return false;
    }
    this.#json.set(key, new TextDecoder().decode(asset.bytes));
    return true;
  }

  /** The JSON the story's data stores under a key, if it holds it. */
  readonly dataJson = (key: string): string | undefined => this.#json.get(key);

  /**
   * A library version as it leaves the server, for a view or a page:
   * its data the JSON itself, never the key (data.ts's servedVersion).
   */
  served(version: LibraryVersion): LibraryVersion {
    return servedVersion(version, this.dataJson);
  }

  /** Every library version, as views and pages take them (served). */
  servedLibraries(): LibraryVersion[] {
    return this.record.libraries.map((v) => this.served(v));
  }

  /**
   * Takes in a beat's "data": each name's JSON, given as it is or, where
   * the host reads the person's files, as {"file": "/abs/coasts.json"},
   * stored by its content (data.ts), and put in the beat's library as
   * "data:<name>" by the key it is stored under; null as null, which
   * removes it from the beat on. The input comes back without "data",
   * so a draft, a replacement and a commit take it as they take the
   * library. A name given data in "library" itself is refused: it goes
   * in "data". Errors name the data and say what went wrong and what
   * to send; never a file's contents.
   */
  async #takeData(
    input: unknown,
  ): Promise<{ input: unknown } | { errors: string[] }> {
    if (!isPlainObject(input)) {
      return { input };
    }
    const errors: string[] = [];
    const sentLibrary = input.library;
    if (isPlainObject(sentLibrary)) {
      for (const name of Object.keys(sentLibrary)) {
        if (isDataName(name)) {
          errors.push(
            `library.${name}: the story's data goes in "data" beside "library", {"data": {"${dataNameOf(name)}": …}}, and a component imports it as "${name}"`,
          );
        }
      }
    }
    if (!("data" in input)) {
      return errors.length > 0 ? { errors } : { input };
    }
    const files = this.host.dataFiles;
    const { data, ...rest } = input;
    if (!isPlainObject(data)) {
      return {
        errors: [
          ...errors,
          `data: an object from each name to its JSON, {"coasts": [[-70.1, 41.2], …]}${files === undefined ? "" : `, or to its file, {"coasts": {"file": "/abs/coasts.json"}}`}, and null to remove one`,
        ],
      };
    }
    if (sentLibrary !== undefined && !isPlainObject(sentLibrary)) {
      return { errors };
    }
    const library: Record<string, unknown> = { ...sentLibrary };
    for (const [name, value] of Object.entries(data)) {
      const at = `data.${name}`;
      const problem = dataNameProblem(name);
      if (problem !== null) {
        errors.push(`${at}: ${problem}`);
        continue;
      }
      const given = dataGiven(value);
      if (given.kind === "remove") {
        library[dataEntry(name)] = null;
        continue;
      }
      let text: string;
      if (given.kind === "file") {
        const path = given.path;
        if (files === undefined) {
          errors.push(
            `${at}: this server can't read your computer, so it can't read ${path}; send the JSON itself, {"data": {"${name}": <the JSON>}}`,
          );
          continue;
        }
        const wrong = dataPathProblem(path);
        if (wrong !== null) {
          errors.push(`${at}: ${path} could not be used: ${wrong}`);
          continue;
        }
        let read: string;
        try {
          read = (await files.read(path)).text;
        } catch (err) {
          errors.push(
            `${at}: ${path} could not be used: ${(err as Error).message}`,
          );
          continue;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(read);
        } catch (err) {
          errors.push(`${at}: ${path} ${notJson(err)}`);
          continue;
        }
        text = JSON.stringify(parsed);
      } else {
        text = JSON.stringify(given.value);
      }
      const bytes = new TextEncoder().encode(text);
      const big = dataSizeProblem(bytes.length);
      if (big !== null) {
        errors.push(`${at}: ${big}`);
        continue;
      }
      const key = dataKey(await digest(text));
      if (!(await this.#readData(key))) {
        await this.host.store.putAsset(key, bytes, DATA_TYPE);
        this.#json.set(key, text);
      }
      library[dataEntry(name)] = key;
    }
    if (errors.length > 0) {
      return { errors };
    }
    return {
      input:
        Object.keys(library).length === 0 && sentLibrary === undefined
          ? rest
          : { ...rest, library },
    };
  }

  /**
   * Readies the libraries folds read, where the engine cannot load one
   * the moment it is needed, as an engine elsewhere cannot: every
   * version is loaded now, and every committed beat folded once, so the
   * hooks its fold calls are answered before anything folds it in
   * passing (manifest.ts).
   */
  async #prepare(): Promise<void> {
    if (this.#engine.libraryNow !== undefined) {
      return;
    }
    for (let v = 0; v <= this.record.libraries.length; v++) {
      await this.#load(v);
    }
    await this.#folding(() => this.scene());
  }

  /** Loads a stored library version through the engine. */
  async #load(version: number): Promise<void> {
    const loaded = await this.#engine.library(version, this.#jobLibraries());
    if ("errors" in loaded) {
      throw new Error(
        `library version ${version} no longer loads: ${loaded.errors.join("; ")}`,
      );
    }
    this.#libraries.set(version, loaded.library);
  }

  /**
   * Runs a fold, and runs it again for as long as it asked a component
   * a question the engine had not answered yet, once the engine has.
   * In this process a fold reads the components themselves and runs
   * once. `work` must be pure, since it may run more than once.
   */
  async #folding<T>(work: () => T, fresh: readonly Fresh[] = []): Promise<T> {
    for (let round = 1; ; round++) {
      const out = work();
      const missed = this.#engine.missed?.() ?? [];
      if (missed.length === 0) {
        return out;
      }
      if (round > FOLD_ROUNDS || this.#engine.answer === undefined) {
        throw new Error(
          `a fold still asked ${missed.length} questions of its components after ${round} rounds`,
        );
      }
      await this.#engine.answer(missed, this.#jobLibraries(fresh));
    }
  }

  /**
   * The library version the next beat builds on: the one the latest
   * beat renders with, 0 before any component. It need not be the last
   * version made, since a replaced beat or a removed one may have made
   * versions that the latest beat does not use.
   */
  get libraryVersion(): number {
    return this.record.beats.at(-1)?.library ?? 0;
  }

  /** The scene after every committed beat. */
  scene(upTo?: string): Scene {
    let scene = EMPTY_SCENE;
    for (const entry of this.record.beats) {
      scene = foldBeat(scene, entry.beat, this.library(entry.library)).end;
      if (entry.id === upTo) {
        break;
      }
    }
    return scene;
  }

  /**
   * Standard components plus a library version's own, as folds read
   * them; version 0 is the standard components alone.
   */
  library(version: number = this.libraryVersion): Library {
    let lib = this.#libraries.get(version);
    if (lib === undefined) {
      if (this.#engine.libraryNow === undefined) {
        throw new Error(`library version ${version} is not loaded`);
      }
      lib = this.#engine.libraryNow(version, this.#jobLibraries());
      this.#libraries.set(version, lib);
    }
    return lib;
  }

  /**
   * Validates a beat and commits it, or returns every error found. With
   * `"replace": "b6"` beside the script, the beat goes in place of b6
   * rather than after the latest, as `#plan` describes. With `"commit":
   * "<id>"` in place of a beat, it is that draft's beat, changed first
   * by any "edits", "library", "story", "params" and "from" beside it
   * (#forCommit), and checked again over the story as it now is.
   */
  submit(input: unknown): Promise<SubmitResult> {
    const waiting = {};
    this.#waiting.add(waiting);
    const run = this.#queue.then(async (): Promise<SubmitResult> => {
      this.#waiting.delete(waiting);
      this.#before = this.#found();
      try {
        return this.#behind(await this.#submitInTurn(input));
      } finally {
        this.#before = undefined;
      }
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /** A beat's commit, in its turn in the queue; see submit. */
  async #submitInTurn(given: unknown): Promise<SubmitResult> {
    const before = JSON.stringify(this.#carried);
    this.#landed = undefined;
    const took = await this.#takeData(given);
    if ("errors" in took) {
      this.#lastRejected = true;
      return rejected(took.errors);
    }
    const input = took.input;
    const drawn = draftOnly(input);
    if (drawn.length > 0) {
      this.#lastRejected = true;
      return rejected(drawn);
    }
    // With "commit", the beat is that draft's, or the reason it cannot
    // be.
    const from =
      isPlainObject(input) && "commit" in input
        ? this.#forCommit(input)
        : { input };
    if ("errors" in from) {
      this.#lastRejected = true;
      return { ...rejected(from.errors), ...from.told };
    }
    const commit = "commit" in from ? from.commit : undefined;
    // The draft's beat as this call leaves it, its library's edits
    // applied, once its edits are known to apply (#plan).
    let resolved: Record<string, unknown> | undefined;
    this.#committing = commit?.was.id;
    try {
      const result = await this.#submit(from.input, {
        resolved: (beat) => {
          resolved = beat;
        },
        ...(commit === undefined ? {} : { draft: commit }),
      });
      this.#lastRejected = !result.ok;
      if (!result.ok) {
        if (commit === undefined) {
          this.#noteUnkept(from.input);
          return result;
        }
        return {
          ...result,
          draft: await this.#refusedCommit(result, commit, resolved),
        };
      }
      if (commit !== undefined) {
        await this.#changeDraft(commit.was.id, { committed: result.beat });
      }
      return {
        ...result,
        ...(result.replaced === undefined
          ? {}
          : {
              replaced: {
                ...result.replaced,
                beats: this.record.beats.map((b) => b.id),
              },
            }),
        ...(commit === undefined ? {} : { draft: committedFrom(commit) }),
      };
    } catch (err) {
      const beat = this.#landed;
      if (beat !== undefined) {
        // It committed, and something after failed: the answer says it
        // committed, so it is never sent again, and what failed.
        this.#lastRejected = false;
        this.#fault("submit", err);
        if (commit !== undefined) {
          await this.#changeDraft(commit.was.id, { committed: beat });
        }
        return {
          ok: true,
          beat,
          warnings: [],
          snapshot: await this.snapshot(),
          faults: [AFTER_COMMIT.answer],
          ...(commit === undefined ? {} : { draft: committedFrom(commit) }),
        };
      }
      // Whatever a beat contains, the answer is a verdict, never a crash.
      this.#lastRejected = true;
      return this.#failed("submit", err);
    } finally {
      this.#landed = undefined;
      this.#committing = undefined;
      await this.#storeCarried(before);
    }
  }

  /**
   * A refused commit's draft, as the refusal leaves it: checked over the
   * story as it now is, with this call's edits when they applied (they
   * did once the beat could be read), so a commit with its id alone
   * commits it once it holds. A draft whose beat could not be read again
   * is as it was.
   */
  async #refusedCommit(
    result: Extract<SubmitResult, { ok: false }>,
    commit: Committing,
    resolved: Record<string, unknown> | undefined,
  ): Promise<FromDraft> {
    if (resolved === undefined || result.fault === true) {
      return { ...committedFrom(commit), unchanged: true };
    }
    await this.#changeDraft(commit.was.id, {
      beat: resolved,
      ok: this.#heldBack.has(result),
      beats: this.#beatsNow(),
      warnings: result.warnings,
    });
    const line = firstLine(resolved);
    const { line: _, ...rest } = committedFrom(commit);
    return { ...rest, ...(line === undefined ? {} : { line }) };
  }

  /**
   * Validates a beat without committing it and keeps it as a draft:
   * the same checks as submit, replacing included, plus a picture of
   * where it would end. Nothing is shown, and nothing of the story
   * changes. `"draft": true` keeps the beat as a new draft, under the id
   * the result gives; `"draft": "<id>"` revises that draft in place,
   * with "edits" to its JSON and "library", "story", "params" and
   * "from" beside them, and checks it again over the story as it now
   * is. A draft keeps its beat whenever its edits apply, errors and all,
   * so that edits fix it; when they do not apply, nothing changes.
   *
   * With `"sweep": {"st": [3.5, 3.56, 3.8]}` beside the beat, the
   * picture is a contact sheet of the beat's end at each value, and the
   * warnings include those found only at some of them, so a mechanism
   * can be looked at in several positions before it is committed.
   *
   * With `"at": ["opens", "cut"]`, it is a sheet of the beat as each
   * word begins, as the viewer would play it on estimated timing, and
   * then its end, so a broken middle is seen before it is committed.
   * `"parts": ["helix"]` lists every keyed element of those nodes, with
   * where each is drawn, where the beat ends.
   */
  draft(input: unknown, options: PictureOptions = {}): Promise<DraftResult> {
    const waiting = {};
    this.#waiting.add(waiting);
    const run = this.#queue.then(async (): Promise<DraftResult> => {
      this.#waiting.delete(waiting);
      return this.#behind(await this.#draftInTurn(input, options));
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /** A draft, in its turn in the queue; see draft. */
  async #draftInTurn(
    given: unknown,
    options: PictureOptions,
  ): Promise<DraftResult> {
    const took = await this.#takeData(given);
    if ("errors" in took) {
      return rejected(took.errors);
    }
    const input = took.input;
    if (!isPlainObject(input)) {
      return rejected([
        `draft: send a beat as a JSON object with "draft": true, or {"draft": "<id>", "edits": [...]} to revise a draft`,
      ]);
    }
    const { draft, ...sent } = input;
    if ("commit" in sent) {
      return rejected([
        `commit: a call drafts or commits, not both: {"commit": "<id>"} commits a draft, with "edits" to change it first, and a beat without "draft" commits at once`,
      ]);
    }
    let was: Draft | undefined;
    let edits = 0;
    let body: Record<string, unknown> = sent;
    if (typeof draft === "string") {
      const found = this.#draftNamed(draft, "draft");
      if ("errors" in found) {
        return rejected(found.errors);
      }
      was = found.draft;
      const revised = this.#revised(was, sent, "draft");
      if ("errors" in revised) {
        return { ...rejected(revised.errors), draft: unchangedFrom(was) };
      }
      body = revised.input;
      edits = revised.edits;
    } else if (draft !== true) {
      return rejected([
        `draft: true keeps this beat as a new draft, which the user does not see; a draft's id, such as "d3f9a2b", revises that draft. To commit a beat at once, leave "draft" out`,
      ]);
    }
    const basis = this.#basis(body);
    let kept: Record<string, unknown> | undefined;
    const result = await this.#check(body, options, (beat) => {
      kept = beat;
    });
    if (kept === undefined || (!result.ok && result.fault === true)) {
      // Its edits did not apply, or VizMode failed: nothing was kept,
      // and a draft revised is as it was.
      return {
        ...result,
        ...(kept === undefined ? {} : { basis }),
        ...(was === undefined ? {} : { draft: unchangedFrom(was) }),
      };
    }
    const fields = {
      beat: kept,
      ok: result.ok,
      beats: this.#beatsNow(),
      warnings: result.warnings,
    };
    let id: string;
    if (was === undefined) {
      id = await this.#keepDraft(fields);
    } else {
      id = was.id;
      await this.#changeDraft(id, fields);
    }
    const line = firstLine(kept);
    return {
      ...result,
      basis,
      draft: { id, edits, ...(line === undefined ? {} : { line }) },
    };
  }

  /**
   * A result, with how many calls arrived while it waited or ran and
   * now wait behind it (Behind).
   */
  #behind<T extends object>(result: T): T & Behind {
    const behind = this.#waiting.size;
    return behind === 0 ? result : { ...result, behind };
  }

  /**
   * The beat `"commit"` stands for: the draft it names, changed by any
   * "edits", "library", "story", "params" and "from" beside it. Refused,
   * with errors that say why and what to send instead, when the story
   * has no such draft, when it is committed already, or when what came
   * beside it does not apply; `told` then names the draft, as it was.
   */
  #forCommit(
    input: Readonly<Record<string, unknown>>,
  ):
    | { input: unknown; commit: Committing }
    | { errors: string[]; told: { draft?: FromDraft } } {
    const { commit, ...sent } = input;
    if ("draft" in sent) {
      return {
        errors: [
          `draft: a call drafts or commits, not both: {"commit": "<id>"} commits a draft, with "edits" to change it first; {"draft": "<id>", "edits": [...]} revises one without committing it`,
        ],
        told: {},
      };
    }
    const found = this.#draftNamed(commit, "commit");
    if ("errors" in found) {
      return { errors: found.errors, told: {} };
    }
    const was = found.draft;
    const revised = this.#revised(was, sent, "commit");
    if ("errors" in revised) {
      return { errors: revised.errors, told: { draft: unchangedFrom(was) } };
    }
    const since = sceneSince(was.beats, this.record.beats);
    return {
      input: revised.input,
      commit: {
        was,
        edits: revised.edits,
        ...(since === undefined ? {} : { since }),
      },
    };
  }

  /**
   * A draft's beat with what came beside its id: "edits" to its JSON,
   * "library" entries over its own (edits to one it holds going to its
   * copy), "story" and "params" fields over its own, "from" in place of
   * its own, and, to draw it, "sweep", "at" and "parts". "replace", if
   * it comes, must name where the draft goes already. Refused, naming
   * what does not apply, so the draft stays as it was.
   */
  #revised(
    d: Draft,
    sent: Readonly<Record<string, unknown>>,
    use: "draft" | "commit",
  ): { input: Record<string, unknown>; edits: number } | { errors: string[] } {
    const { replace, library, ...body } = d.beat;
    const beside = `"${use}": "${d.id}"`;
    const drawn = use === "draft" ? ["sweep", "at", "parts"] : [];
    const errors: string[] = [];
    for (const k of Object.keys(sent)) {
      if (k === "replace") {
        if (sent.replace !== replace) {
          errors.push(
            `replace: draft ${d.id} goes ${replace === undefined ? "after the latest beat" : `in place of ${typeof replace === "string" ? replace : JSON.stringify(replace)}`}, and stays there; to put a beat elsewhere, send it whole, with "draft": true for a new draft`,
          );
        }
      } else if (
        !["edits", "library", "story", "params", "from", ...drawn].includes(k)
      ) {
        errors.push(
          `${k}: beside ${beside}, change draft ${d.id}'s beat with "edits" to its JSON, not "${k}"; or send a whole beat with "draft": true for a new draft`,
        );
      }
    }
    if (errors.length > 0) {
      return { errors };
    }
    let beat: Record<string, unknown> = body;
    if (sent.edits !== undefined) {
      // A commit's edits change the draft as it is, every edit sent
      // beside its id before already in it, so one sent again misses:
      // the error says the draft holds it, and how to commit as it is.
      const edited = editBeat(draftText(body), sent.edits, {
        beat: `draft ${d.id}`,
        what: `draft ${d.id}'s JSON`,
        read:
          use === "commit"
            ? `Edits beside "commit" change draft ${d.id} as it now is, which holds every edit already sent beside its id: {"commit": "${d.id}"} alone commits it as it is`
            : `it is draft ${d.id}'s beat as its latest answer showed it, one step per line`,
      });
      if ("errors" in edited) {
        return edited;
      }
      beat = edited.value;
    }
    const story =
      sent.story === undefined
        ? {}
        : {
            story:
              isPlainObject(beat.story) && isPlainObject(sent.story)
                ? { ...beat.story, ...sent.story }
                : sent.story,
          };
    // Params beside the id join the beat's own, a param it names taking
    // the new definition, null removing it, as in any beat.
    const params =
      sent.params === undefined
        ? {}
        : {
            params:
              isPlainObject(beat.params) && isPlainObject(sent.params)
                ? { ...beat.params, ...sent.params }
                : sent.params,
          };
    // Its own components with what came: edits to one it holds go to its
    // copy; anything else goes on to the beat's own check, as in any beat.
    let components: Record<string, unknown> = {};
    if (sent.library !== undefined && !isPlainObject(sent.library)) {
      components = { library: sent.library };
    } else if (library !== undefined || sent.library !== undefined) {
      const own = isPlainObject(library) ? library : {};
      const next: Record<string, unknown> = { ...own };
      for (const [name, entry] of Object.entries(
        isPlainObject(sent.library) ? sent.library : {},
      )) {
        const mine = own[name];
        if (isPlainObject(entry) && typeof mine === "string") {
          const done = resolveEdits(
            { [name]: entry },
            {},
            {
              held: {
                sources: { [name]: mine },
                what: () => `draft ${d.id}'s ${name}`,
                read: () =>
                  `Edits beside ${beside} go to the draft's own ${name}, as its latest answer had it`,
              },
            },
          );
          if ("errors" in done) {
            errors.push(...done.errors);
            continue;
          }
          next[name] = (done.library as Record<string, unknown>)[name];
        } else {
          next[name] = entry;
        }
      }
      if (errors.length > 0) {
        return { errors };
      }
      components = { library: next };
    }
    const shown = Object.fromEntries(
      drawn.filter((k) => k in sent).map((k) => [k, sent[k]]),
    );
    const from = sent.from ?? beat.from;
    const { from: _, ...rest } = beat;
    return {
      input: {
        ...rest,
        ...story,
        ...params,
        ...components,
        ...(replace === undefined ? {} : { replace }),
        ...(from === undefined ? {} : { from }),
        ...shown,
      },
      edits: Array.isArray(sent.edits) ? sent.edits.length : 0,
    };
  }

  /**
   * The draft `"draft"` or `"commit"` names, refused, saying why and
   * what to send instead, when the story has none by that id or it is
   * committed already.
   */
  #draftNamed(
    id: unknown,
    key: "draft" | "commit",
  ): { draft: Draft } | { errors: string[] } {
    if (typeof id !== "string") {
      return {
        errors: [
          `${key}: the id of a draft, as its answer gives it, such as "d3f9a2b"${key === "draft" ? `, or true to keep this beat as a new draft` : ""}`,
        ],
      };
    }
    const found = this.#drafts.find((d) => d.id === id);
    if (found === undefined) {
      const open = this.#drafts.filter((d) => d.committed === undefined);
      return {
        errors: [
          `${key}: this story has no draft "${id}": a story keeps its latest ${DRAFTS_KEPT} drafts, so an older one is gone, and a draft of another story is never this one's. ${open.length === 0 ? "It has no draft now" : `Its drafts now are ${open.map((d) => this.#draftLabel(d)).join(", ")}`}. Send the beat whole, with "draft": true to draft it again, or without it to commit it`,
        ],
      };
    }
    if (found.committed !== undefined) {
      return {
        errors: [
          `${key}: draft ${id} is committed already, as ${found.committed}; to change ${found.committed}, send {"replace": "${found.committed}", "edits": [...]}, with "draft": true to see the change first`,
        ],
      };
    }
    return { draft: found };
  }

  /**
   * A draft as errors and readouts name it: its id, its first line, and
   * where it goes: `d3f9a2b ("The tilt…", after b4)`.
   */
  #draftLabel(d: Draft): string {
    const line = firstLine(d.beat);
    const replace = d.beat.replace;
    const after = d.beats.at(-1)?.split("@")[0];
    const where =
      typeof replace === "string"
        ? `in place of ${replace}`
        : after === undefined
          ? "as the first beat"
          : `after ${after}`;
    return `${d.id} (${line === undefined ? "" : `"${quotedLine(line)}", `}${where})`;
  }

  /**
   * The story's drafts not committed, oldest first, each with its id,
   * first line and where it goes, and what changed in the story since
   * it was checked: a readout's line, or "" when there are none.
   */
  draftsLine(): string {
    const open = this.#drafts.filter(
      (d) => d.committed === undefined && d.id !== this.#committing,
    );
    if (open.length === 0) {
      return "";
    }
    const named = open.map((d) => {
      const since = sceneSince(d.beats, this.record.beats);
      const state = !d.ok
        ? "; it had errors"
        : since === undefined
          ? ""
          : `; ${since} since, so its commit checks it again`;
      const label = this.#draftLabel(d);
      return state === "" ? label : `${label.slice(0, -1)}${state})`;
    });
    return `drafts (the user sees none): ${named.join(" · ")}; {"commit": "<id>"} commits one, {"draft": "<id>", "edits": [...]} revises one`;
  }

  /** The story's drafts, oldest first, committed ones included. */
  drafts(): readonly Draft[] {
    return this.#drafts;
  }

  /**
   * Keeps a new draft under a new id, which it returns; the oldest past
   * DRAFTS_KEPT goes. Stored where the host stores them.
   */
  async #keepDraft(fields: Omit<Draft, "id">): Promise<string> {
    const id = newDraftId(this.#drafts.map((d) => d.id));
    this.#drafts = [...this.#drafts, { id, ...fields }].slice(-DRAFTS_KEPT);
    await this.#storeDrafts();
    return id;
  }

  /** Changes a draft in place, keeping its id and its place. */
  async #changeDraft(
    id: string,
    change: Partial<Omit<Draft, "id">>,
  ): Promise<void> {
    this.#drafts = this.#drafts.map((d) =>
      d.id === id ? { ...d, ...change } : d,
    );
    await this.#storeDrafts();
  }

  async #storeDrafts(): Promise<void> {
    try {
      await this.host.store.saveDrafts?.(this.#drafts);
    } catch (err) {
      // Lost only if the session then leaves memory: a later commit of
      // one is refused, saying it is gone, never wrong.
      this.host.log?.(`the drafts were not stored: ${String(err)}`);
    }
  }

  /**
   * Notes the new components a refused beat sent, which nothing kept,
   * so a later beat that uses one without its source is told why it is
   * unknown (#whyUnknown).
   */
  #noteUnkept(input: unknown): void {
    const library = isPlainObject(input) ? input.library : undefined;
    if (!isPlainObject(library)) {
      return;
    }
    const own = this.#sourcesFor(undefined);
    for (const [name, entry] of Object.entries(library)) {
      if (
        entry !== null &&
        !isDataName(name) &&
        !(name in own) &&
        !(name in this.#carried)
      ) {
        this.#unkept.add(name);
      }
    }
  }

  /** Each committed beat, as a draft is stamped with them. */
  #beatsNow(): string[] {
    return this.record.beats.map((b) => `${b.id}@${b.committed}`);
  }

  /**
   * What a draft is checked against, as the beats stand when it runs:
   * calls sent together, a beat and then a draft, may run in an order,
   * or with a rejection, that the author did not expect.
   */
  #basis(input: unknown): DraftBasis {
    const beats = this.record.beats;
    const replace =
      typeof input === "object" && input !== null && "replace" in input
        ? input.replace
        : undefined;
    const index = beats.findIndex((b) => b.id === replace);
    const lost = this.#lastRejected ? ({ lastRejected: true } as const) : {};
    if (index >= 0) {
      return {
        after: beats[index - 1]?.id ?? null,
        replacing: beats[index]!.id,
        ...lost,
      };
    }
    return { after: beats.at(-1)?.id ?? null, ...lost };
  }

  /**
   * The check of a draft, in its turn in the queue (draft): `keep` is
   * given the beat to keep once its edits, to the beat and to its
   * library, are known to apply.
   */
  async #check(
    input: unknown,
    options: PictureOptions,
    keep: (beat: Record<string, unknown>) => void,
  ): Promise<DraftResult> {
    try {
      let sweep: unknown;
      let at: unknown;
      let parts: unknown;
      let body = input;
      if (
        typeof input === "object" &&
        input !== null &&
        ("sweep" in input || "at" in input || "parts" in input)
      ) {
        ({ sweep, at, parts, ...body } = input as Record<string, unknown>);
      }
      const patched = await this.#unpatch(body);
      if ("errors" in patched) {
        return rejected(patched.errors);
      }
      body = patched.input;
      const whole = body;
      // What the draft is asked to draw never decides whether the beat
      // holds: a word, param, node or region it cannot draw is said in
      // a note, never a warning or an error, and the picture is drawn
      // without it, so the edits and components sent beside it are
      // kept, and nothing of it counts against the draft's commit (#188).
      const words = checkWords(at);
      const listed = partNames(parts);
      const unseen = [
        ...words.told,
        ...("errors" in listed
          ? listed.errors.map((e) => `${e}, so no parts are listed`)
          : []),
      ];
      if (sweep !== undefined && words.words.length > 0) {
        unseen.push(
          `"at" and "sweep" each choose what the draft's picture draws, so it is drawn at the words and not swept; give one of them`,
        );
        sweep = undefined;
      }
      const problem =
        options.region === undefined
          ? undefined
          : regionProblem(options.region);
      if (problem !== undefined) {
        unseen.push(`${problem}, so the picture shows the whole frame`);
      }
      const region = problem === undefined ? options.region : undefined;
      const taken = await this.#takeImages(body);
      if ("errors" in taken) {
        return { ...rejected([...taken.errors]), ...noted(unseen) };
      }
      body = taken.input;
      // What the draft could not draw is told with what the beat has
      // wrong, in one answer, not one a call.
      const planned = await this.#plan(body, {
        resolved: (library) => {
          if (isPlainObject(whole)) {
            keep(draftBody(whole, library));
          }
        },
      });
      if (!planned.ok) {
        return { ...planned, ...noted(unseen) };
      }
      // Its series is weighed as a commit weighs it, and nothing done.
      const series = await this.#weighSeries(body);
      if ("errors" in series) {
        return { ...rejected([...series.errors]), ...noted(unseen) };
      }
      const v =
        series.warnings.length === 0
          ? planned
          : {
              ...planned,
              warnings: [...planned.warnings, ...series.warnings],
            };
      // Its clocks, and its relaxing params, read as at the beat's
      // end, on estimated timing, at the pace its audience is spoken
      // to, as the pictures at its words are drawn.
      const audience = audienceOf(body) ?? this.record.audience;
      const timeline = await this.#folding(() => {
        const t = this.#timeline(v.index);
        t.push({
          id: "check",
          beat: v.beat,
          library: v.library,
          ...(audience === undefined ? {} : { audience }),
        });
        return t;
      }, v.fresh);
      const last = timeline.length - 1;
      const clocks = timeline.timed(last, timeline.schedule(last).duration);
      const end = (
        params: Readonly<Record<string, number | boolean>>,
        label?: string,
      ): DrawTile => ({
        state: v.folded.end,
        library: v.version,
        params: { ...clocks, ...params },
        ...(label === undefined ? {} : { label }),
      });
      const libraries = this.#jobLibraries(v.fresh);
      const images = this.images();
      const said = this.#spokenLines(v.folded.lines, body);
      const spoken = said.length === 0 ? {} : { spoken: said };
      // Pictures taken in under a name, and where an anchor said twice
      // bound, told beside the warnings.
      const notes = [
        ...v.notes,
        ...taken.notes,
        ...(v.folded.notes ?? []).map((n) => n.message),
      ];
      const drawing = await this.#engine.draw(
        {
          tiles: [end({})],
          width: options.width ?? 1280,
          images,
          ...("names" in listed ? { parts: listed.names } : {}),
          ...(region === undefined ? {} : { region }),
        },
        libraries,
      );
      const listing =
        drawing.parts === undefined ? {} : { parts: drawing.parts };
      // Each word as the viewer plays it alone; a word the beat lacks is
      // left out of the sheet, and said.
      const moments: { word: string; t: number }[] = [];
      for (const word of words.words) {
        try {
          moments.push({
            word,
            t: momentOf(word, v.folded, timeline, last, "at"),
          });
        } catch (err) {
          const why = err instanceof Error ? err.message : String(err);
          unseen.push(`${why}; so the picture leaves "${word}" out`);
        }
      }
      if (moments.length > 0) {
        return await this.#checkMoments(v, moments, {
          timeline,
          end: end({}, "its end"),
          had: drawing.issues[0]!,
          images,
          libraries,
          extra: { ...spoken, ...listing },
          notes: [...notes, ...unseen],
          audience,
          ...(options.columns === undefined
            ? {}
            : { columns: options.columns }),
          ...(region === undefined ? {} : { region }),
        });
      }
      const tiles =
        sweep === undefined
          ? undefined
          : sweepTiles(sweep, beatParams(v.folded));
      for (const e of tiles?.errors ?? []) {
        unseen.push(
          `${e}; so ${tiles!.tiles.length > 0 ? "the sheet leaves it out" : "the picture is the beat's end alone"}`,
        );
      }
      if (tiles === undefined || tiles.tiles.length === 0) {
        const png = await this.#png(drawing.svg, "the draft's picture", region);
        return {
          ok: true,
          warnings: v.warnings,
          png,
          ...spoken,
          ...listing,
          ...noted([...notes, ...unseen]),
        };
      }
      const sheet = await this.#engine.draw(
        {
          tiles: tiles.tiles.map((t) => end(t.params, t.label)),
          width: 1600,
          columns: options.columns ?? sheetColumns(tiles.tiles.length),
          images,
          sides: true,
          ...(region === undefined ? {} : { region }),
        },
        libraries,
      );
      // What only some values show, said once with every value that
      // shows it; what the beat's own end shows is already reported.
      const had = new Set(drawing.issues[0]!.map(formatIssue));
      const found = new Map<string, string[]>();
      tiles.tiles.forEach((tile, i) => {
        for (const issue of sheet.issues[i]!) {
          const line =
            issue.severity === "error"
              ? `it fails to draw: ${formatIssue(issue)}`
              : formatIssue(issue);
          if (!had.has(formatIssue(issue))) {
            found.set(line, [...(found.get(line) ?? []), tile.label]);
          }
        }
      });
      return {
        ok: true,
        warnings: [
          ...v.warnings,
          ...[...found].map(([line, at]) => `at ${at.join("; ")}: ${line}`),
          ...sidesThatJump(tiles.tiles, sheet.sides, beatParams(v.folded)),
        ],
        png: await this.#png(sheet.svg, "the draft's sheet", region),
        sweep: tiles.tiles.map((t) => t.label),
        ...spoken,
        ...listing,
        ...noted([...notes, ...unseen]),
      };
    } catch (err) {
      return this.#failed("draft", err);
    }
  }

  /**
   * A draft's sheet of a beat at the words asked for, then at its end:
   * each moment as the viewer plays it alone, on estimated timing,
   * with what goes wrong only at some moment reported once, naming the
   * words where it does.
   */
  async #checkMoments(
    v: Plan,
    moments: readonly { readonly word: string; readonly t: number }[],
    o: {
      readonly timeline: Timeline;
      readonly end: DrawTile;
      readonly had: readonly Issue[];
      readonly images: ImageTable;
      readonly libraries: Libraries;
      readonly extra: Partial<Extract<DraftResult, { ok: true }>>;
      /** Its notes, what it was asked to draw and could not among them. */
      readonly notes: readonly string[];
      readonly audience: Audience | undefined;
      readonly columns?: number;
      readonly region?: Region;
    },
  ): Promise<DraftResult> {
    const words = moments.map((m) => m.word);
    const tiles: DrawTile[] = moments.map(({ t }) => ({
      chapter: v.index,
      t,
      mode: "alone",
    }));
    tiles.push(o.end);
    const chapters: JobChapter[] = [
      ...this.#chapters(v.index),
      {
        id: "check",
        beat: v.beat,
        library: v.version,
        lines: v.folded.lines.map(lineEntry),
        ...(o.audience === undefined ? {} : { audience: o.audience }),
      },
    ];
    const sheet = await this.#engine.draw(
      {
        chapters,
        tiles,
        width: 1600,
        columns: o.columns ?? sheetColumns(tiles.length),
        images: o.images,
        ...(o.region === undefined ? {} : { region: o.region }),
      },
      o.libraries,
    );
    const had = new Set(o.had.map(formatIssue));
    const found = new Map<string, string[]>();
    words.forEach((word, i) => {
      for (const issue of sheet.issues[i]!) {
        const line =
          issue.severity === "error"
            ? `it fails to draw: ${formatIssue(issue)}`
            : formatIssue(issue);
        if (!had.has(formatIssue(issue))) {
          found.set(line, [...(found.get(line) ?? []), `"${word}"`]);
        }
      }
    });
    return {
      ok: true,
      warnings: [
        ...v.warnings,
        ...[...found].map(([line, at]) => `at ${at.join(", ")}: ${line}`),
      ],
      png: await this.#png(sheet.svg, "the draft's sheet", o.region),
      moments: [...words.map((w) => `"${w}"`), "its end"],
      ...(sheet.labels === undefined ? {} : { labels: sheet.labels }),
      ...o.extra,
      ...noted(o.notes),
    };
  }

  /**
   * Keeps the carried components where the host keeps them, if it keeps
   * them anywhere but here and they changed since `before`. A store that
   * fails costs them only if the session then leaves memory, so the beat
   * it followed still answers.
   */
  async #storeCarried(before: string): Promise<void> {
    const store = this.host.store;
    if (
      store.saveCarried === undefined ||
      JSON.stringify(this.#carried) === before
    ) {
      return;
    }
    try {
      await store.saveCarried({ ...this.#carried });
    } catch (err) {
      this.host.log?.(`carried components were not stored: ${String(err)}`);
    }
  }

  /**
   * A patch, `"replace"` with `"edits"` to the beat it names, as the
   * whole beat it stands for (patch.ts); any other input as it came.
   */
  async #unpatch(
    input: unknown,
  ): Promise<{ input: unknown } | { errors: string[] }> {
    const again = await this.#refresh(input);
    if (again !== undefined) {
      return again;
    }
    return resolvePatch(input, this.record.beats, (id) =>
      noBeatToReplace(id, this.record.beats),
    );
  }

  /**
   * A beat sent again as it is, `{"replace": "b4"}` with no edits or
   * none in the list, as the whole beat it stands for: the beat as
   * committed, with each of its own components it draws that changed
   * since, by a later beat or as scene_new carried it, in its library
   * as it stands now. Refused when none did, since it would
   * commit what is there. With `"library"` beside it, the beat as
   * committed with that library: a component changed from this beat
   * on, in one call. With `"story"` beside it and no library, the beat
   * as committed, its components too, with the story's fields changed:
   * a poster or a title set on a beat already committed. Undefined for
   * any other input.
   */
  async #refresh(
    input: unknown,
  ): Promise<{ input: unknown } | { errors: string[] } | undefined> {
    if (!isPlainObject(input) || typeof input.replace !== "string") {
      return undefined;
    }
    const { replace, edits, library, story } = input;
    if (
      Object.keys(input).some(
        (k) =>
          k !== "replace" && k !== "edits" && k !== "library" && k !== "story",
      ) ||
      (edits !== undefined && !(Array.isArray(edits) && edits.length === 0))
    ) {
      return undefined;
    }
    const index = this.record.beats.findIndex((b) => b.id === replace);
    const entry = this.record.beats[index];
    if (entry === undefined) {
      return { errors: [noBeatToReplace(replace, this.record.beats)] };
    }
    const told = story === undefined ? {} : { story };
    // A change to components alone, from this beat on: the beat as
    // committed, with the library sent, which #plan resolves and holds
    // to every later beat.
    if (library !== undefined) {
      return { input: { ...entry.beat, library, ...told, replace } };
    }
    // A change to the story alone: the beat as committed, components
    // and all, so nothing it draws changes.
    if (story !== undefined) {
      return { input: { ...entry.beat, story, replace } };
    }
    const folded = await this.#folding(() => this.#fold(index));
    const drawn = new Set(
      [folded.start, ...folded.states].flatMap((s) =>
        s.nodes.map((n) => n.use),
      ),
    );
    const was = this.#sourcesFor(replace);
    const now = { ...this.#sourcesFor(undefined), ...this.#carried };
    const changed: Record<string, string> = {};
    // Its own components it draws, and the modules they import.
    const seen = new Set<string>();
    const visit = (name: string): void => {
      const source = now[name];
      if (seen.has(name) || source === undefined) {
        return;
      }
      seen.add(name);
      if (source !== was[name]) {
        changed[name] = source;
      }
      for (const m of sourceImports(source)) {
        visit(m);
      }
    };
    for (const name of drawn) {
      if (!isModuleName(name)) {
        visit(name);
      }
    }
    // A copy of its own it holds goes current too, drawn or not.
    for (const name of Object.keys(entry.beat.library ?? {})) {
      visit(name);
    }
    if (Object.keys(changed).length === 0) {
      // Its own components it draws, each the current one already: as
      // committed, or carried on to it by a bare replace of an earlier
      // beat, which brings the beats after it along.
      const own = [...seen].filter(isComponentName);
      const why =
        own.length === 0
          ? "it draws none of the story's own components"
          : `the ${listOf(own)} it draws ${own.length === 1 ? "is" : "are"} the current ${own.length === 1 ? "one" : "ones"} already (a bare replace of an earlier beat carries what it changes on through the beats after it)`;
      return {
        errors: [
          `replace: ${replace} would commit as it is: ${why}, so nothing would change; to change it, send "edits" to it or the whole beat, or "story" beside "replace" to change the story's fields`,
        ],
      };
    }
    // A carried one is left out, for the commit to take as carried
    // ones are taken, and its readout to say so.
    const kept = Object.fromEntries(
      Object.entries({ ...entry.beat.library, ...changed }).filter(
        ([name]) => !(name in this.#carried),
      ),
    );
    const { library: _, ...rest } = entry.beat;
    return {
      input: {
        ...rest,
        ...(hasComponents(kept) ? { library: kept } : {}),
        replace,
      },
    };
  }

  /**
   * Validates a beat where it would go: after the latest, or in place
   * of the beat that `"replace"` names. Nothing is stored.
   *
   * A replacement is checked over the scene the beats before it leave.
   * Then every later beat is checked again, as committed, over the
   * scene the replacement leaves, since each beat starts where the one
   * before it ends. If any of them would fail, so does the replacement,
   * with errors that name that beat.
   *
   * Components a replacement leaves out are kept from the beat it
   * replaces. If it changes none, it renders with that beat's library
   * version and every later beat keeps its own. If it does change some,
   * the session reads as if it had been committed that way from the
   * start: the changes hold from the replaced beat on, up to a later
   * beat that changes the same component again. So each later beat
   * renders with a new version, its own changes over the edited ones.
   * New versions go after the existing ones, which are never altered.
   *
   * A picture the beat names that the session does not hold is told as
   * this host takes pictures (images.ts's pictureError).
   */
  async #plan(input: unknown, o: PlanOptions = {}): Promise<Plan | Rejected> {
    const plan = await this.#planned(input, o);
    const reach = pictureReach(this.host);
    return plan.ok || (!reach.files && reach.web)
      ? plan
      : {
          ...plan,
          errors: plan.errors.map((e) => pictureError(e, reach)),
        };
  }

  /** The id a beat takes: the one it replaces, or the next. */
  #beatId(replace: string | undefined): string {
    return replace ?? `b${this.record.beats.length + 1}`;
  }

  /**
   * How the story's voice takes a pronunciation (voices.ts). A host with
   * no speech sends nothing, and a readout shows the respelling.
   */
  #pronunciation(): Pronunciation {
    return this.host.tts === null
      ? "respelling"
      : this.storyVoice().pronunciation;
  }

  /** The voices the host offers: its own, or VizMode's catalog. */
  #catalog(): VoiceCatalog {
    return this.host.voices ?? VOICES;
  }

  /**
   * The voice the story is told in: its own, or the catalog's default
   * where it names none. One the catalog no longer has, as a voice
   * retired, is told in the default, and the server's log says so once
   * a session.
   */
  storyVoice(): Voice {
    return resolveVoice(this.record.voice, this.#catalog(), (line) => {
      if (!this.#voiceNoted.has(line)) {
        this.#voiceNoted.add(line);
        this.host.log?.(`${this.record.id}: ${line}`);
      }
    });
  }

  /**
   * Tells the story in another voice of the catalog's, by its key, or in
   * the default with null. Validated against the catalog; a key it lacks
   * is refused, in words for whoever asked. The lines already narrated
   * keep their audio, and are never voiced again because of it: those in
   * another voice than the story's count among the lines waiting for
   * narration (voice(), otherVoiceLines()) until the owner asks for them
   * to be narrated again. Internal so far: no tool or view sets it.
   */
  async setStoryVoice(
    key: string | null,
  ): Promise<{ ok: true; changed: boolean } | { ok: false; error: string }> {
    const catalog = this.#catalog();
    if (key !== null && !Object.hasOwn(catalog.voices, key)) {
      return {
        ok: false,
        error: `"${key}" is not a voice VizMode has; the voices are ${Object.keys(
          catalog.voices,
        )
          .map((k) => `"${k}"`)
          .join(", ")}`,
      };
    }
    const run = this.#queue.then(async () => {
      const before = this.record.voice;
      if ((key ?? undefined) === before) {
        return { ok: true as const, changed: false };
      }
      if (key === null) {
        delete this.record.voice;
      } else {
        this.record.voice = key;
      }
      try {
        await this.host.store.save(this.record);
      } catch (err) {
        if (before === undefined) {
          delete this.record.voice;
        } else {
          this.record.voice = before;
        }
        throw err;
      }
      this.#tellVoice();
      return { ok: true as const, changed: true };
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /**
   * The lines narrated in a voice other than the story's, as
   * `{beat, line}`, in story order: their audio plays as it was made,
   * and they wait for the owner to ask for them to be narrated again.
   * Audio from before lines recorded their voice counts as LEGACY_VOICE's
   * (voices.ts).
   */
  otherVoiceLines(): { readonly beat: string; readonly line: string }[] {
    const voice = this.storyVoice();
    return this.record.beats.flatMap((b) =>
      b.lines
        .filter((l) => l.audio !== undefined && !inVoice(l, voice))
        .map((l) => ({ beat: b.id, line: l.id })),
    );
  }

  async #planned(input: unknown, o: PlanOptions): Promise<Plan | Rejected> {
    try {
      return await this.#plannedIn(input, o);
    } finally {
      this.#ahead = undefined;
    }
  }

  async #plannedIn(input: unknown, o: PlanOptions): Promise<Plan | Rejected> {
    let replace: string | undefined;
    let body = input;
    let fromStart = false;
    if (isPlainObject(input) && "from" in input) {
      const { from, ...rest } = input;
      if (from !== "start") {
        return rejected([
          `from: "start" is its one value, for the components this call changes to hold from each one's first use; to change them from one beat on, send "replace" with that beat's id and "library" instead`,
        ]);
      }
      if ("replace" in rest) {
        return rejected([
          `from: "start" goes without "replace": a replacement's components hold from its beat on, and "from": "start" holds them from each one's first use. Send one or the other`,
        ]);
      }
      fromStart = true;
      body = rest;
    }
    if (typeof body === "object" && body !== null && "replace" in body) {
      const { replace: target, ...rest } = body as Record<string, unknown>;
      if (typeof target !== "string") {
        return rejected([
          `replace: give the id of a committed beat, such as "b6", or leave it out to add a beat after the latest`,
        ]);
      }
      replace = target;
      body = rest;
    }
    // What "from": "start" names, as sent, before carried ones join it.
    const named =
      isPlainObject(body) && isPlainObject(body.library)
        ? Object.keys(body.library)
        : undefined;
    // Carried components join the beat, and edits to committed or
    // carried components become whole sources, before anything else
    // looks at it; see #keep and resolveEdits.
    let edited: readonly string[] = [];
    let carried: readonly string[] = [];
    let dropped: readonly string[] = [];
    // What this call sets, whole sources: sent, edited or carried. A
    // replacement's hold from its beat on (#recheckLater).
    let sets: Readonly<Record<string, string>> = {};
    // Each component has one current source in a story: the carried
    // one, else the latest beat's. Edits apply to it, whichever beat
    // they come with, and a commit takes every carried one.
    const head = this.#sourcesFor(undefined);
    if (typeof body === "object" && body !== null) {
      const sent = this.#keep((body as { library?: unknown }).library, head);
      if ("errors" in sent) {
        return rejected(sent.errors);
      }
      dropped = sent.dropped;
      if (sent.library !== undefined) {
        const latest = this.record.beats.at(-1)?.id;
        const resolved = resolveEdits(sent.library, head, {
          held: {
            sources: this.#carried,
            what: (name) => `${name}'s carried source`,
            read: (name) =>
              `Edits go to a carried component's source, as scene_new brought it, until a beat commits it; scene_library with "name": "${name}" shows it`,
          },
          ...(latest === undefined ? {} : { latest }),
        });
        if ("errors" in resolved) {
          // The beat's own shape is told too, in the same answer.
          const { library: _, ...rest } = body as Record<string, unknown>;
          const shaped = checkBeatShape(rest, this.#beatId(replace));
          return rejected([
            ...resolved.errors.map((e) => this.#editsWhy(e)),
            ...("errors" in shaped ? shaped.errors : []),
          ]);
        }
        edited = resolved.edited;
        carried = sent.carried;
        body = { ...body, library: resolved.library };
        if (isPlainObject(resolved.library)) {
          // A replacement that resends a component as its beat already
          // had it, as a beat sent whole again to fix its script does,
          // carries it as it is, and sets nothing.
          const had = replace === undefined ? {} : this.#sourcesFor(replace);
          sets = Object.fromEntries(
            Object.entries(resolved.library).filter(
              (e): e is [string, string] =>
                typeof e[1] === "string" &&
                (e[1] !== had[e[0]] || sent.carried.includes(e[0])),
            ),
          );
        }
      }
      // A draft keeps its own components, edits applied, and not the
      // carried ones it did not name, which its commit takes as it
      // finds them; a carried one it dropped stays dropped.
      const library = (body as { library?: unknown }).library;
      o.resolved?.(
        isPlainObject(library)
          ? {
              ...Object.fromEntries(
                Object.entries(library).filter(
                  ([name]) => !sent.carried.includes(name),
                ),
              ),
              ...Object.fromEntries(sent.dropped.map((name) => [name, null])),
            }
          : library,
      );
    }
    const fresh: Fresh[] = [];
    // "from": "start": what the call changes holds from each component's
    // first use, as if written that way from the start. Every beat from
    // the first that has an older one is checked again with it.
    let reach: Plan["reach"];
    let reached: { beats: Later[]; warnings: string[] } | undefined;
    if (fromStart) {
      const library = isPlainObject(body) ? body.library : undefined;
      const started = this.#reachStart(named, library);
      if ("errors" in started) {
        return rejected(started.errors);
      }
      const at = started.first;
      const ids = this.record.beats.slice(Math.max(at, 0)).map((b) => b.id);
      if (!isPlainObject(body) || !("script" in body)) {
        // Without a beat: the first beat that has an older one is
        // committed again, its own copies made the new ones, and every
        // beat after it is checked again, as a replacement is.
        const other = isPlainObject(body)
          ? Object.keys(body).filter((k) => k !== "library" && k !== "story")
          : [];
        if (other.length > 0) {
          return rejected([
            `${other[0]}: "from": "start" without a "script" changes components only, and takes "library" and "story" beside it; to add a beat as well, send its whole "script"`,
          ]);
        }
        if (started.unknown.length > 0) {
          return rejected(started.unknown);
        }
        if (at < 0) {
          return rejected([started.none]);
        }
        const entry = this.record.beats[at]!;
        const own = withSets(
          entry.beat,
          started.sets,
          this.#versionSources(this.record.beats[at - 1]?.library ?? 0, []),
        ).library;
        // One it has only through a version before it, which no
        // committed beat would have made, is given it here.
        const had = this.#versionSources(entry.library, []);
        const added = Object.fromEntries(
          Object.entries(started.sets).filter(
            ([name, source]) =>
              had[name] !== undefined &&
              had[name] !== source &&
              own?.[name] === undefined,
          ),
        );
        const { library: _, ...rest } = entry.beat;
        const lib = { ...own, ...added };
        body = {
          ...rest,
          ...(hasComponents(lib) ? { library: lib } : {}),
          ...(isPlainObject(input) && "story" in input
            ? { story: input.story }
            : {}),
        };
        replace = entry.id;
        sets = started.sets;
        reach = { components: Object.keys(started.sets), beats: ids };
      } else if (at >= 0) {
        // With a beat: the beats before it first, so that it goes on
        // over the scene and the version they now leave.
        const done = await this.#recheckLater(
          at - 1,
          await this.#folding(() => this.#sceneBefore(at)),
          this.record.beats[at - 1]?.library ?? 0,
          true,
          fresh,
          started.sets,
        );
        if ("errors" in done) {
          return rejected([
            ...done.errors,
            reachHint(Object.keys(started.sets), ids[0]!),
          ]);
        }
        if ("beats" in done) {
          this.#ahead = {
            count: this.record.beats.length,
            scene: done.end,
            base: done.beats.at(-1)!.library,
          };
          reached = done;
          reach = { components: Object.keys(started.sets), beats: ids };
        }
      }
    }
    const shape = checkBeatShape(body, this.#beatId(replace));
    if ("errors" in shape) {
      return rejected(shape.errors);
    }
    const beats = this.record.beats;
    // A citation that says nothing of how sure it is takes the story's
    // word, as if the beat had said it.
    const sure = withConfidence(
      shape.beat.script,
      confidenceOf(body) ?? this.record.confidence,
    );
    let beat: Beat =
      sure === shape.beat.script
        ? shape.beat
        : { ...shape.beat, script: sure as Beat["script"] };
    let index = beats.length;
    let replaced: BeatEntry | undefined;
    if (replace !== undefined) {
      index = beats.findIndex((b) => b.id === replace);
      replaced = beats[index];
      if (replaced === undefined) {
        return rejected([noBeatToReplace(replace, beats)]);
      }
      beat = keepComponents(beat, replaced.beat);
    }
    const dropping = await this.#dropping(beat, index);
    if (dropping.length > 0) {
      return rejected(dropping);
    }
    const base =
      index === this.#ahead?.count
        ? this.#ahead.base
        : (beats[index - 1]?.library ?? 0);
    // Later beats that committed a copy of their own of a component this
    // replacement sets, older than it: from this beat on the story draws
    // what it sets, so they are checked again without theirs.
    const supersede =
      replaced === undefined ? {} : supersededLater(sets, beats, index);
    const same =
      replaced !== undefined &&
      sameComponents(beat.library, replaced.beat.library) &&
      Object.keys(supersede).length === 0;
    let version = base;
    if (replaced !== undefined && same) {
      version = replaced.library;
    } else if (beat.library !== undefined && hasComponents(beat.library)) {
      const made = await this.#version(beat.library, base, fresh);
      if ("errors" in made) {
        return rejected(
          made.errors.map((e) => carriedLines(editedLines(e, edited), carried)),
        );
      }
      version = made.version;
    }
    const library = this.#libraryOf(version, fresh);
    const stopped = await this.#stops(beat, index, version, fresh);
    if ("errors" in stopped) {
      return rejected(stopped.errors);
    }
    beat = await this.#picks(stopped.beat, index, version, fresh);
    const folded = await this.#folding(
      () => foldBeat(this.#sceneBefore(index), beat, library),
      fresh,
    );
    const errors = folded.issues.map((i) => i.message);
    const audience = audienceOf(body) ?? this.record.audience;
    const checked = await this.#engine.validate(
      {
        folded,
        library: version,
        images: this.images(),
        ...(audience === undefined ? {} : { audience }),
      },
      this.#jobLibraries(fresh),
    );
    errors.push(...checked.errors);
    const own = replaced?.id ?? `b${this.record.beats.length + 1}`;
    errors.push(...this.#checkPoster(posterOf(body), own, folded));
    errors.push(
      ...unknownSources(
        beat.script,
        withSources(this.record.sources, sourceChanges(body)),
      ),
    );
    if (errors.length > 0) {
      const why = errors.map((e) => this.#whyUnknown(e));
      return {
        ok: false,
        // A change from the start commits the beat it reaches first
        // again, as it was: what fails there is that beat's, as a later
        // beat's is.
        errors:
          reach === undefined || replaced === undefined
            ? why
            : [
                ...why.map((e) => `${replaced.id}, as committed: ${e}`),
                reachHint(reach.components, replaced.id),
              ],
        warnings: checked.warnings,
      };
    }
    const plan: Plan = {
      ok: true,
      beat,
      index,
      replaced,
      folded,
      library,
      version,
      fresh,
      later: [],
      upgraded: reached?.beats ?? [],
      carried: false,
      taken: carried,
      dropped,
      warnings: [...(reached?.warnings ?? []), ...checked.warnings],
      notes: [],
      standard: checked.standard,
      ...(reach === undefined ? {} : { reach }),
    };
    if (replaced === undefined) {
      if (reached !== undefined) {
        return plan;
      }
      // The earlier beats its component changes reach, when none of
      // them would show it; otherwise a note of those that would. An
      // edit's notes are the later beats' rechecks instead.
      const upgraded = await this.#upgradeUnseen(index, base, version, fresh);
      if (Array.isArray(upgraded)) {
        return { ...plan, upgraded };
      }
      const notes = await this.#changedComponents(
        index,
        base,
        version,
        fresh,
        own,
      );
      // Drawn the same to the eye where the beats rest, but not where
      // a control can take them, or not under the same part names.
      return {
        ...plan,
        notes: notes.length > 0 ? notes : [unlikeNote(upgraded, own)],
      };
    }
    const later = await this.#recheckLater(
      index,
      folded.end,
      version,
      !same,
      fresh,
      sets,
    );
    if ("errors" in later) {
      return {
        ok: false,
        errors: [
          ...later.errors,
          reach === undefined
            ? laterHint(replaced.id)
            : reachHint(reach.components, replaced.id),
        ],
        warnings: checked.warnings,
      };
    }
    if (!("beats" in later)) {
      throw new Error(
        `a recheck compared ${later.differs}, and was not asked to`,
      );
    }
    const all = beats.map((b) => b.id);
    return {
      ...plan,
      later: later.beats,
      carried: !same && later.beats.length > 0,
      warnings: [...checked.warnings, ...later.warnings],
      notes: [
        ...(reach !== undefined
          ? []
          : Object.entries(supersede).map(([name, ids]) =>
              supersededNote(name, ids, replaced.id, all),
            )),
        ...this.#keptOlder(
          replaced.id,
          folded,
          beat,
          version,
          later.beats.at(-1)?.library ?? version,
          fresh,
        ),
      ],
    };
  }

  /**
   * The earlier beats a new beat's component changes may reach without
   * a word: those that had, until now, the sources it changes, and the
   * beats after them, each moved to a version with the new ones if every
   * one of them draws the same with it (#sameDrawing); none when
   * nothing it changes is earlier. When one would draw differently, the
   * first that would, with the components changed, and the versions
   * made for them taken back out of `fresh`.
   */
  async #upgradeUnseen(
    index: number,
    base: number,
    version: number,
    fresh: Fresh[],
  ): Promise<Later[] | { differs: string; names: string[] }> {
    if (version === base) {
      return [];
    }
    const was = this.#versionSources(base, fresh);
    const now = this.#versionSources(version, fresh);
    const sets = Object.fromEntries(
      Object.entries(now).filter(
        ([name, source]) => was[name] !== undefined && was[name] !== source,
      ),
    );
    const names = Object.keys(sets);
    const beats = this.record.beats.slice(0, index);
    const at = beats.findIndex((b) => {
      const had = this.#versionSources(b.library, fresh);
      return names.some((name) => had[name] === was[name]);
    });
    if (at < 0) {
      return [];
    }
    const made = fresh.length;
    const done = await this.#recheckLater(
      at - 1,
      await this.#folding(() => this.#sceneBefore(at)),
      beats[at - 1]?.library ?? 0,
      true,
      fresh,
      sets,
      true,
    );
    if ("beats" in done) {
      return done.beats;
    }
    fresh.splice(made);
    const components = names.filter(isComponentName);
    return {
      differs: "differs" in done ? done.differs : beats[at]!.id,
      names: components.length > 0 ? components : names,
    };
  }

  /**
   * What `"from": "start"` brings to the beginning: each component the
   * call names, by its source once resolved, or every current one when
   * it names none, wherever a committed beat has another; and the index
   * of the first beat that does, -1 for none, with what to say then.
   * `named` is what "library" named as sent, before carried ones joined
   * it; `library` the library resolved.
   */
  #reachStart(
    named: readonly string[] | undefined,
    library: unknown,
  ):
    | {
        sets: Record<string, string>;
        first: number;
        none: string;
        /** For each component named that no committed beat has, why not. */
        unknown: string[];
      }
    | { errors: string[] } {
    const lib = isPlainObject(library) ? library : {};
    const errors = Object.entries(lib)
      .filter(([, source]) => source === null)
      .map(
        ([name]) =>
          `library.${name}: null drops a component from a beat on, so it cannot hold from the start; drop it with a beat of its own, without "from"`,
      );
    if (errors.length > 0) {
      return { errors };
    }
    const wanted: Record<string, string> =
      named === undefined
        ? { ...this.#sourcesFor(undefined), ...this.#carried }
        : Object.fromEntries(
            Object.entries(lib).filter(
              (e): e is [string, string] => typeof e[1] === "string",
            ),
          );
    const beats = this.record.beats;
    const sets: Record<string, string> = {};
    let first = -1;
    for (const [name, source] of Object.entries(wanted)) {
      const at = beats.findIndex((b) => {
        const had = this.#versionSources(b.library, [])[name];
        return had !== undefined && had !== source;
      });
      if (at >= 0) {
        sets[name] = source;
        first = first < 0 ? at : Math.min(first, at);
      }
    }
    const asked = (named ?? []).filter((name) => typeof lib[name] === "string");
    const unknown = asked.filter(
      (name) =>
        !beats.some(
          (b) => this.#versionSources(b.library, [])[name] !== undefined,
        ),
    );
    const none =
      asked.length > 0
        ? `from: every beat that has ${listOf(asked)} has ${asked.length === 1 ? "this one" : "these"} already, so "from": "start" would change nothing`
        : `from: every beat has its components as they are now, so "from": "start" would change nothing`;
    return {
      sets,
      first,
      none,
      unknown: unknown.map(
        (name) =>
          `library.${name}: no committed beat has ${name}, so "from": "start" has nowhere to bring it; send it with the beat that first uses it`,
      ),
    };
  }

  /**
   * What a replacement keeps that is older than the current one: each
   * component it draws or holds a copy of whose source, in the version
   * it renders with, is not the one the latest beat will have. A
   * replacement keeps the components its beat had unless it sends them,
   * so a fix to its script leaves its drawing as it was; this says so,
   * in the answer of the call that did it.
   */
  #keptOlder(
    id: string,
    folded: Folded,
    beat: Beat,
    version: number,
    latest: number,
    fresh: readonly Fresh[],
  ): string[] {
    const mine = this.#versionSources(version, fresh);
    const current = this.#versionSources(latest, fresh);
    const names = new Set([
      ...[folded.start, ...folded.states].flatMap((s) =>
        s.nodes.map((n) => n.use),
      ),
      ...Object.keys(beat.library ?? {}),
    ]);
    const older = [...names].filter(
      (name) =>
        !isModuleName(name) &&
        mine[name] !== undefined &&
        current[name] !== undefined &&
        mine[name] !== current[name],
    );
    if (older.length === 0) {
      return [];
    }
    const one = older.length === 1;
    const which = older
      .map(
        (name) =>
          `${name} ${entryMark(name, mine[name]!)}, where the current one is ${entryMark(name, current[name]!)}`,
      )
      .join("; ");
    return [
      `${id} keeps the ${one ? "version" : "versions"} of ${listOf(older)} it was committed with, older than the current ${one ? "one" : "ones"} (${which}): a replacement keeps its beat's components unless it sends them. {"replace": "${id}"} alone brings ${id} to the current ones, and the beats after it; {"from": "start"} alone brings every beat`,
    ];
  }

  /**
   * Checks every beat after `index` again, as committed, over `end`,
   * the scene the edited beat now leaves. With `rebuild`, the edit
   * changed components, so each later beat that has changes of its own
   * gets a new version of them over the edited ones. Returns the version
   * each renders with, the scene it ends in and the scene the last one
   * ends in, any warning the edit gave it, or errors that name the beat.
   *
   * What `sets` gives holds from where it is first had: a later beat's
   * own copy of a component gives way to it if the beats before already
   * draw it, and becomes it if not, as in the beat that brought the
   * component in, which a change from the start reaches back to
   * (#reachStart).
   *
   * With `same`, nothing is validated: each beat is only compared with
   * itself as committed, folded and drawn (#sameDrawing), and the first
   * that differs is named, for a change to reach the earlier beats only
   * when none of them would show it.
   */
  async #recheckLater(
    index: number,
    end: Scene,
    version: number,
    rebuild: boolean,
    fresh: Fresh[],
    sets: Readonly<Record<string, string>> = {},
    same = false,
  ): Promise<
    | { beats: Later[]; warnings: string[]; end: Scene }
    | { errors: string[] }
    | { differs: string }
  > {
    const errors: string[] = [];
    const warnings: string[] = [];
    const beats: Later[] = [];
    let scene = end;
    // The scene each beat started from before the edit, to tell the
    // warnings the edit brought from those the beat already had.
    let before = await this.#folding(() => this.#sceneBefore(index + 1));
    let running = version;
    for (const entry of this.record.beats.slice(index + 1)) {
      const where = `${entry.id}, as committed`;
      let v = entry.library;
      const trimmed = withSets(
        entry.beat,
        sets,
        this.#versionSources(running, fresh),
      );
      if (rebuild) {
        if (trimmed.library !== undefined && hasComponents(trimmed.library)) {
          const made = await this.#version(trimmed.library, running, fresh);
          if ("errors" in made) {
            if (same) {
              return { differs: entry.id };
            }
            errors.push(...made.errors.map((e) => `${where}: ${e}`));
            break;
          }
          running = made.version;
        }
        v = running;
      }
      const library = this.#libraryOf(v, fresh);
      const start = scene;
      const folded = await this.#folding(
        () => foldBeat(start, entry.beat, library),
        fresh,
      );
      if (same) {
        const was = before;
        const old = await this.#folding(
          () => foldBeat(was, entry.beat, this.library(entry.library)),
          fresh,
        );
        if (!(await this.#sameDrawing(old, entry.library, folded, v, fresh))) {
          return { differs: entry.id };
        }
        beats.push({
          id: entry.id,
          library: v,
          scene: folded.end.name,
          ...(trimmed === entry.beat ? {} : { beat: trimmed }),
        });
        scene = folded.end;
        before = old.end;
        continue;
      }
      const own = folded.issues.map((i) => i.message);
      const checked = await this.#engine.validate(
        {
          folded,
          library: v,
          inMotion: "warning",
          images: this.images(),
          ...(this.record.audience === undefined
            ? {}
            : { audience: this.record.audience }),
        },
        this.#jobLibraries(fresh),
      );
      own.push(...checked.errors);
      warnings.push(
        ...checked.warnings
          .filter((w) => w.startsWith("as played"))
          .map((w) => `${entry.id}: ${w}`),
      );
      errors.push(...own.map((e) => `${where}: ${e}`));
      const was = before;
      const old = await this.#folding(
        () => foldBeat(was, entry.beat, this.library(entry.library)).end,
        fresh,
      );
      if (own.length === 0) {
        const [had, now] = await this.#engine.warnings(
          {
            states: [
              { scene: old, library: entry.library },
              { scene: folded.end, library: v },
            ],
            images: this.images(),
          },
          this.#jobLibraries(fresh),
        );
        const seen = new Set(had);
        for (const w of now ?? []) {
          if (!seen.has(w)) {
            warnings.push(`${entry.id}: ${w}`);
          }
        }
      }
      beats.push({
        id: entry.id,
        library: v,
        scene: folded.end.name,
        ...(trimmed === entry.beat ? {} : { beat: trimmed }),
      });
      scene = folded.end;
      before = old;
    }
    return errors.length > 0 ? { errors } : { beats, warnings, end: scene };
  }

  /**
   * Whether a committed beat draws the same with another version: the
   * same fold, so the same nodes, steps, lines and timing, and the same
   * frames, compared as structure, so the same marks under the same key
   * paths, at every state the beat shows, a quarter, half and three
   * quarters through each param it animates, and, where it ends, at the
   * values its controls, drags, clicks, orbits and clocks can move its
   * params to (engine.ts's runDiffers, `exact`). Then the beat may take
   * the version with nothing for anyone to see.
   */
  async #sameDrawing(
    old: Folded,
    had: number,
    now: Folded,
    version: number,
    fresh: readonly Fresh[],
  ): Promise<boolean> {
    if (JSON.stringify(old) !== JSON.stringify(now)) {
      return false;
    }
    const states = statesShown(old);
    return (
      (await this.#engine.differs(
        {
          states: states.map((scene, i) => ({
            scene,
            library: had,
            ...(i === states.length - 1 ? { reach: true as const } : {}),
          })),
          library: version,
          images: this.images(),
          exact: true,
        },
        this.#jobLibraries(fresh),
      )) < 0
    );
  }

  /** A library version's sources, whether stored or only planned. */
  #versionSources(
    version: number,
    fresh: readonly Fresh[],
  ): Readonly<Record<string, string>> {
    return (
      fresh.find((f) => f.version.version === version)?.version.sources ??
      this.record.libraries[version - 1]?.sources ??
      {}
    );
  }

  /**
   * A new library version: `changes` compiled over version `base`. Its
   * number follows every version made so far, this plan's included,
   * since versions are never renumbered and viewers know them by number.
   */
  async #version(
    changes: Readonly<Record<string, string | null>>,
    base: number,
    fresh: Fresh[],
  ): Promise<{ version: number } | { errors: string[] }> {
    const previous =
      fresh.find((f) => f.version.version === base)?.version ??
      this.record.libraries[base - 1];
    const compiled = await compileLibrary(
      changes,
      previous,
      this.host.compiler,
      this.library(0),
    );
    if ("errors" in compiled) {
      return compiled;
    }
    // A version this plan made already with the very same sources, as
    // the beats a change reaches back to get, serves again.
    const sources = compiled.version.sources;
    const again = fresh.find((f) => {
      const had = f.version.sources;
      const names = Object.keys(had);
      return (
        names.length === Object.keys(sources).length &&
        names.every((name) => had[name] === sources[name])
      );
    });
    if (again !== undefined) {
      return { version: again.version.version };
    }
    const version = this.record.libraries.length + fresh.length + 1;
    const made: LibraryVersion = { version, ...compiled.version };
    // Its data is to hand, as stored with the story, or it is said.
    const lost: string[] = [];
    for (const { name, key } of dataOf(made.sources)) {
      if (!(await this.#readData(key))) {
        lost.push(
          `data.${name}: the story's store no longer holds it (${key}); send it again in "data"`,
        );
      }
    }
    if (lost.length > 0) {
      return { errors: lost };
    }
    // The load check: every module loads and exports a component.
    const before = this.#jobLibraries(fresh);
    const loaded = await this.#engine.library(version, {
      library: (v) => before.library(v),
      compiled: (v) =>
        v === version
          ? runnable(made.compiled, this.dataJson)
          : before.compiled(v),
      latest: () => version,
    });
    if ("errors" in loaded) {
      return loaded;
    }
    fresh.push({ version: made, library: loaded.library });
    return { version };
  }

  /**
   * Says which earlier beats would look different with a component this
   * beat changes, as notes, which never stop a beat. Those beats keep
   * the library version they were committed with, so they draw as they
   * did (#upgradeUnseen moves them only when none would look
   * different); but the nodes they leave on screen are drawn by this
   * beat's version from its start, so in a played story the drawing
   * changes there, without a transition. A change no earlier beat
   * shows, such as one to how a stage they never reach draws, says
   * nothing: each beat's states are drawn with both versions and
   * compared. Nothing when the beat makes no new version or changes no
   * component an earlier beat drew.
   *
   * Only news is told: a beat already drawn differently by the version
   * this one builds on was out of step before it, and was named when
   * that happened, so a component reworked beat after beat does not
   * name the same early beat at every commit.
   */
  async #changedComponents(
    index: number,
    base: number,
    version: number,
    fresh: readonly Fresh[],
    own: string,
  ): Promise<string[]> {
    const changes = await this.#folding(
      () => this.#componentChanges(index, base, version, fresh),
      fresh,
    );
    const libraries = this.#jobLibraries(fresh);
    const images = this.images();
    const differs = (
      b: { library: number; states: readonly Scene[] },
      library: number,
    ): Promise<number> =>
      this.#engine.differs(
        {
          states: b.states.map((scene) => ({ scene, library: b.library })),
          library,
          images,
        },
        libraries,
      );
    const notes: string[] = [];
    for (const { name, via, drew, carried } of changes) {
      const shown: string[] = [];
      for (const b of drew) {
        if (
          (await differs(b, version)) >= 0 &&
          (b.library === base || (await differs(b, base)) < 0)
        ) {
          shown.push(b.id);
        }
      }
      if (shown.length === 0) {
        continue;
      }
      // The nodes on screen as this beat begins are drawn as the beat
      // before ends, so they switch visibly only if that end differs.
      const prior = drew.at(-1)!;
      const switching =
        carried.length > 0 &&
        prior.id === this.#idBefore(index) &&
        shown.includes(prior.id) &&
        (await this.#engine.differs(
          {
            states: [{ scene: prior.states.at(-1)!, library: prior.library }],
            library: version,
            images,
          },
          libraries,
        )) >= 0;
      const beats = beatList(
        shown,
        drew.map((b) => b.id),
      );
      const one = shown.length === 1;
      const from = switching
        ? `, and ${carried.join(", ")}, on screen as ${own} begins, ${carried.length === 1 ? "switches" : "switch"} to the new ${name} at its start, with no transition`
        : "";
      notes.push(
        `${name}${via === undefined ? "" : `, through its import of ${via},`} changes in ${own}, and ${beats} would look different with the new one, so ${one ? "it keeps" : "they keep"} the ${name} ${one ? "it was" : "they were"} committed with${from}. To bring every beat from ${name}'s first use to the new one, "from": "start" goes beside the beat and its "library"; once it is committed, {"from": "start"} alone does it`,
      );
    }
    return notes;
  }

  /**
   * The beat with each animate that names a point, "to": "@owl.prov",
   * given the number that stops the node riding a path by its param
   * nearest that point, as the scene stands when the step starts. The
   * beat is stored with the number, so it folds anywhere, as a beat
   * whose author worked out 0.75 by hand would.
   */
  async #stops(
    beat: Beat,
    index: number,
    version: number,
    fresh: readonly Fresh[],
  ): Promise<{ beat: Beat } | { errors: string[] }> {
    const named = beat.script.flatMap((step, i) =>
      "animate" in step &&
      typeof step.animate === "string" &&
      typeof step.to === "string"
        ? [i]
        : [],
    );
    if (named.length === 0) {
      return { beat };
    }
    const library = this.#libraryOf(version, fresh);
    const steps = [...beat.script];
    const errors: string[] = [];
    for (const i of named) {
      const step = steps[i] as ParamMove;
      const before = await this.#folding(
        () =>
          foldBeat(
            this.#sceneBefore(index),
            { ...beat, script: steps.slice(0, i) },
            library,
          ).end,
        fresh,
      );
      const found = await this.#engine.nearest(
        {
          scene: before,
          library: version,
          param: step.animate,
          name: (step.to as string).slice(1),
          images: this.images(),
        },
        this.#jobLibraries(fresh),
      );
      if ("error" in found) {
        errors.push(`${describeStep(step, i)}: ${found.error}`);
      } else {
        steps[i] = { ...step, to: found.value };
      }
    }
    return errors.length > 0
      ? { errors }
      : { beat: { ...beat, script: steps } };
  }

  /**
   * The beat with each name that picks, a label's "to": "helix.r*",
   * given the part it picks: of r0, r1, …, the one that shows most as
   * the scene stands once the step naming it has happened. The beat is
   * stored with the name picked, "helix.r7", so the label keeps to that
   * rung as the drawing turns afterward, and folds anywhere, as a beat
   * whose author had chosen r7 by hand would.
   */
  async #picks(
    beat: Beat,
    index: number,
    version: number,
    fresh: readonly Fresh[],
  ): Promise<Beat> {
    const touched = (step: Step): string[] => {
      if ("add" in step) {
        return [step.add]
          .flat()
          .flatMap((n) => (typeof n === "string" ? [] : [n.id]));
      }
      if ("set" in step && step.props !== undefined) {
        return [step.set].flat();
      }
      return [];
    };
    // Most beats have none: a step that names none is never drawn.
    const naming = beat.script.flatMap((step, i) =>
      touched(step).length > 0 && JSON.stringify(step).includes("*") ? [i] : [],
    );
    if (naming.length === 0) {
      return beat;
    }
    const library = this.#libraryOf(version, fresh);
    const steps = [...beat.script];
    for (const i of naming) {
      const scene = await this.#folding(
        () =>
          foldBeat(
            this.#sceneBefore(index),
            { ...beat, script: steps.slice(0, i + 1) },
            library,
          ).end,
        fresh,
      );
      const picked = await this.#engine.picks(
        {
          scene,
          library: version,
          nodes: touched(steps[i]!),
          images: this.images(),
        },
        this.#jobLibraries(fresh),
      );
      if (Object.keys(picked).length > 0) {
        steps[i] = withPicks(steps[i]!, picked);
      }
    }
    return { ...beat, script: steps };
  }

  /** The id of the beat before `index`, if there is one. */
  #idBefore(index: number): string | undefined {
    return this.record.beats[index - 1]?.id;
  }

  /**
   * The components a new version changes that earlier beats drew: for
   * each, the beats that drew it, with the states each shows, and the
   * nodes drawn by it on screen as the beat at `index` begins. A
   * component imports a module, so a changed module changes it too,
   * `via` that module.
   */
  #componentChanges(
    index: number,
    base: number,
    version: number,
    fresh: readonly Fresh[],
  ): {
    name: string;
    via: string | undefined;
    drew: { id: string; library: number; states: Scene[] }[];
    carried: string[];
  }[] {
    const made = fresh.find((f) => f.version.version === version)?.version;
    if (made === undefined) {
      return [];
    }
    const before = this.record.libraries[base - 1]?.sources ?? {};
    const edited = Object.keys(made.sources).filter(
      (name) =>
        before[name] !== undefined && before[name] !== made.sources[name],
    );
    // A component draws differently when a module it imports, or one
    // those import, changes, though its own source is the same.
    const through = new Map<string, string>();
    const modules = new Set(
      edited.filter((name) => isModuleName(name) || isDataName(name)),
    );
    if (modules.size > 0) {
      const reaches = (name: string, seen: Set<string>): string | undefined => {
        for (const m of moduleImports(made.compiled[name] ?? "")) {
          if (modules.has(m)) {
            return m;
          }
          if (!seen.has(m)) {
            seen.add(m);
            const deeper = reaches(m, seen);
            if (deeper !== undefined) {
              return deeper;
            }
          }
        }
        return undefined;
      };
      for (const name of Object.keys(made.sources)) {
        const m = isComponentName(name) ? reaches(name, new Set()) : undefined;
        if (m !== undefined && !edited.includes(name)) {
          through.set(name, m);
        }
      }
    }
    const changed = [...edited.filter(isComponentName), ...through.keys()];
    if (changed.length === 0) {
      return [];
    }
    // The earlier beats, folded once, each with the states it shows.
    const folds: { id: string; library: number; folded: Folded }[] = [];
    let scene = EMPTY_SCENE;
    for (const entry of this.record.beats.slice(0, index)) {
      const folded = foldBeat(scene, entry.beat, this.library(entry.library));
      folds.push({ id: entry.id, library: entry.library, folded });
      scene = folded.end;
    }
    const out = [];
    for (const name of changed) {
      const drew = folds
        .filter(({ folded }) =>
          [folded.start, ...folded.states].some((s) =>
            s.nodes.some((n) => n.use === name),
          ),
        )
        .map(({ id, library, folded }) => ({
          id,
          library,
          states: statesShown(folded),
        }));
      if (drew.length === 0) {
        continue;
      }
      out.push({
        name,
        via: through.get(name),
        drew,
        carried: scene.nodes
          .filter((n) => n.use === name)
          .map((n) => `"${n.id}"`),
      });
    }
    return out;
  }

  /**
   * The library a beat goes on with: the components it names, and every
   * component scene_new carried in that it does not name and that
   * differs from the one committed where it goes. `"Gear": null` leaves
   * a carried Gear out instead, and the beat's commit drops it. A
   * library that is not an object goes on as sent, for the beat's shape
   * check to name. Nothing changes here: the commit does (#submit).
   */
  #keep(
    library: unknown,
    own: Readonly<Record<string, string>>,
  ):
    | {
        library: unknown;
        carried: readonly string[];
        dropped: readonly string[];
      }
    | { errors: string[] } {
    if (
      library !== undefined &&
      (typeof library !== "object" ||
        library === null ||
        Array.isArray(library))
    ) {
      return { library, carried: [], dropped: [] };
    }
    const sent: Record<string, unknown> = { ...library };
    const dropped: string[] = [];
    const errors: string[] = [];
    for (const [name, entry] of Object.entries(sent)) {
      if (entry !== null) {
        continue;
      }
      if (name in this.#carried) {
        delete sent[name];
        dropped.push(name);
        continue;
      }
      // A committed component: dropped from this beat on, if nothing
      // uses it (#plan checks that).
      if (name in own) {
        continue;
      }
      delete sent[name];
      if (isDataName(name)) {
        const held = Object.keys(own).filter(isDataName).map(dataNameOf);
        errors.push(
          `data.${dataNameOf(name)}: null removes data the story holds, and it holds no "${dataNameOf(name)}" (${held.length === 0 ? "it holds no data" : `its data: ${held.join(", ")}`})`,
        );
        continue;
      }
      const carried = Object.keys(this.#carried);
      errors.push(
        `library.${name}: null drops a committed component, or one scene_new carried in, and there is no ${name}${carried.length === 0 ? "" : ` (carried: ${carried.join(", ")})`}${Object.keys(own).length === 0 ? "" : ` (committed: ${Object.keys(own).join(", ")})`}`,
      );
    }
    if (errors.length > 0) {
      return { errors };
    }
    const carried = Object.keys(this.#carried).filter(
      (name) =>
        !(name in sent) &&
        !dropped.includes(name) &&
        this.#carried[name] !== own[name],
    );
    for (const name of carried) {
      sent[name] = this.#carried[name];
    }
    return library === undefined && carried.length === 0
      ? { library: undefined, carried, dropped }
      : { library: sent, carried, dropped };
  }

  /**
   * Why a beat may not drop the committed components it gives as null:
   * a node on screen when it starts, or one it adds, still draws with
   * one, or a component it keeps draws one with use(). Earlier beats
   * keep the version they were committed with, so nothing before it
   * changes.
   */
  async #dropping(beat: Beat, index: number): Promise<string[]> {
    const dropped = Object.entries(beat.library ?? {})
      .filter(([, source]) => source === null)
      .map(([name]) => name);
    if (dropped.length === 0) {
      return [];
    }
    const before = await this.#folding(() => this.#sceneBefore(index));
    const added = beat.script.flatMap((step) =>
      "add" in step && typeof step.add === "object"
        ? (Array.isArray(step.add) ? step.add : [step.add]).filter(
            (n): n is SceneNode => typeof n === "object" && n !== null,
          )
        : [],
    );
    const sources = {
      ...(this.record.libraries[
        (this.record.beats[index - 1]?.library ?? 0) - 1
      ]?.sources ?? {}),
      ...beat.library,
    };
    const errors: string[] = [];
    for (const name of dropped) {
      const nodes = [
        ...new Set(
          [...before.nodes, ...added]
            .filter((n) => n.use === name)
            .map((n) => `"${n.id}"`),
        ),
      ];
      const drawers = Object.entries(sources)
        .filter(
          ([other, src]) =>
            other !== name &&
            typeof src === "string" &&
            new RegExp(`\\buse\\(\\s*["'\`]${name}["'\`]`).test(src),
        )
        .map(([other]) => other);
      if (nodes.length > 0 || drawers.length > 0) {
        errors.push(
          `library.${name}: null drops a committed component from this beat on, but ${[
            ...(nodes.length === 0
              ? []
              : [
                  `${nodes.length === 1 ? "node" : "nodes"} ${nodes.join(", ")} still ${nodes.length === 1 ? "uses" : "use"} it`,
                ]),
            ...(drawers.length === 0
              ? []
              : [
                  `${drawers.join(", ")} ${drawers.length === 1 ? "draws" : "draw"} it with use()`,
                ]),
          ].join(
            ", and ",
          )}; remove ${nodes.length + drawers.length === 1 ? "that" : "those"} first, in this beat or an earlier one, or keep ${name}`,
        );
      }
    }
    return errors;
  }

  /**
   * Takes components and modules from another story of the user's as
   * carried (scene_new's `library`, fork.ts's Carried): the next draft
   * or beat draws with them, edits apply to them, and the next beat
   * commits them, unless it names them. The data they import comes with
   * them by its key, its JSON copied from `from`, the other story's
   * store, where this story's does not hold it.
   */
  carry(
    sources: Readonly<Record<string, string>>,
    from?: Pick<SessionStore, "getAsset">,
  ): Promise<void> {
    const run = this.#queue.then(async () => {
      for (const [name, key] of Object.entries(sources)) {
        if (!isDataName(name) || (await this.#readData(key))) {
          continue;
        }
        const asset = await from?.getAsset(key);
        if (asset !== undefined && asset !== null) {
          await this.host.store.putAsset(key, asset.bytes, DATA_TYPE);
          this.#json.set(key, new TextDecoder().decode(asset.bytes));
        }
      }
      const carried = { ...this.#carried, ...sources };
      // Stored before it is taken, and a failure said: what is carried
      // is not sent again.
      await this.host.store.saveCarried?.(carried);
      this.#carried = carried;
      for (const name of Object.keys(sources)) {
        this.#unkept.delete(name);
      }
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /**
   * The components carried in that the next beat would take, so an
   * answer can say which.
   */
  carried(): string[] {
    const own = this.#sourcesFor(undefined);
    return Object.keys(this.#carried).filter(
      (name) => this.#carried[name] !== own[name],
    );
  }

  /**
   * Which beats draw an older source of a component than the current
   * one, the latest beat's, for every component where any does: a
   * line for the readout, or "" when every beat that has each
   * component has the current one.
   */
  componentVersions(): string {
    const beats = this.record.beats;
    const all = beats.map((b) => b.id);
    const current = this.#sourcesFor(undefined);
    const parts: string[] = [];
    for (const [name, source] of Object.entries(current)) {
      if (isModuleName(name)) {
        continue;
      }
      const older: string[] = [];
      const now: string[] = [];
      for (const b of beats) {
        const had = this.record.libraries[b.library - 1]?.sources[name];
        if (had !== undefined) {
          (had === source ? now : older).push(b.id);
        }
      }
      if (older.length > 0) {
        parts.push(
          `${name} is older in ${beatList(older, all)} than the current one (${beatList(now, all)})`,
        );
      }
    }
    return parts.length === 0
      ? ""
      : `versions: ${parts.join(" · ")}; each beat draws as it was committed, and {"from": "start"} alone brings every beat to the current ones`;
  }

  /**
   * A component's current source, the one edits go to: carried, as
   * scene_new brought it, or else as the latest beat has it.
   */
  currentSource(
    name: string,
  ): { readonly source: string; readonly carried: boolean } | undefined {
    // Data has no source to read: scene_library names it, never shows it.
    if (isDataName(name)) {
      return undefined;
    }
    const carried = this.#carried[name];
    if (carried !== undefined) {
      return { source: carried, carried: true };
    }
    const own = this.#sourcesFor(undefined)[name];
    return own === undefined ? undefined : { source: own, carried: false };
  }

  /**
   * The data a component's current source imports, each as the readout
   * names it, "coasts 21.4 KB #a1b2c3", or said to be missing: for
   * scene_library, which never shows the data itself.
   */
  dataImports(name: string): string[] {
    const src = this.currentSource(name);
    if (src === undefined) {
      return [];
    }
    const held = { ...this.#sourcesFor(undefined), ...this.#carried };
    return sourceImports(src.source)
      .filter(isDataName)
      .map((entry) => {
        const key = held[entry];
        return key === undefined
          ? `${dataNameOf(entry)} (the story holds none by that name)`
          : this.#dataLabel(dataNameOf(entry), key);
      });
  }

  /** Data as a readout names it: "coasts 21.4 KB #a1b2c3". */
  #dataLabel(name: string, key: string): string {
    const json = this.#json.get(key);
    const size =
      json === undefined
        ? ""
        : ` ${sizeLabel(new TextEncoder().encode(json).length)}`;
    return `${name}${size} ${dataHash(key)}`;
  }

  /**
   * One line on the state of each of the session's own components, as
   * a readout states them, grouped: committed; committed with a carried
   * version the next beat takes; carried in, not yet committed; a
   * draft's own, which commit with it; or sent but not kept.
   */
  componentStates(): string {
    const own = Object.keys(this.#sourcesFor(undefined)).filter(
      (name) => !isDataName(name),
    );
    const carried = this.carried().filter((name) => !isDataName(name));
    const drafted = new Map<string, string[]>();
    for (const d of this.#drafts) {
      if (d.committed !== undefined || !isPlainObject(d.beat.library)) {
        continue;
      }
      const names = Object.entries(d.beat.library)
        .filter(
          ([name, source]) =>
            typeof source === "string" &&
            !isDataName(name) &&
            !own.includes(name) &&
            !(name in this.#carried),
        )
        .map(([name]) => name);
      if (names.length > 0) {
        drafted.set(d.id, names);
      }
    }
    const inDrafts = new Set([...drafted.values()].flat());
    const unkept = [...this.#unkept].filter(
      (name) =>
        !isDataName(name) &&
        !own.includes(name) &&
        !(name in this.#carried) &&
        !inDrafts.has(name),
    );
    const group = (names: readonly string[], state: string): string[] =>
      names.length === 0 ? [] : [`${names.join(", ")} ${state}`];
    const parts = [
      ...group(
        own.filter((name) => !carried.includes(name)),
        "committed",
      ),
      ...group(
        own.filter((name) => carried.includes(name)),
        "committed, with the story before's version carried in",
      ),
      ...group(
        carried.filter((name) => !own.includes(name)),
        "carried from the story before",
      ),
      ...[...drafted].flatMap(([id, names]) =>
        group(
          names,
          `draft ${id}'s own, which ${names.length === 1 ? "commits" : "commit"} with it`,
        ),
      ),
      ...group(
        unkept,
        `not kept (the call that sent ${unkept.length === 1 ? "it" : "them"} was refused, and a refused call keeps nothing; send ${unkept.length === 1 ? "its" : "each"} whole source again)`,
      ),
    ];
    if (parts.length === 0) {
      return "components: none of the session's own";
    }
    return `components: ${parts.join("; ")}${carried.length === 0 ? "" : `. The next beat or draft takes what is carried unless it names it`}`;
  }

  /**
   * Whether any of the session's own components is carried in, or was
   * sent and not kept: what makes the components line worth a readout.
   */
  componentsUnsettled(): boolean {
    const own = this.#sourcesFor(undefined);
    return (
      this.carried().length > 0 ||
      [...this.#unkept].some((name) => !(name in own))
    );
  }

  /**
   * The latest draft not committed whose own library holds a component,
   * whole; undefined when none does.
   */
  #draftHolding(name: string): Draft | undefined {
    return this.#drafts.findLast((d) => {
      const library = d.beat.library;
      return (
        d.committed === undefined &&
        isPlainObject(library) &&
        typeof library[name] === "string"
      );
    });
  }

  /**
   * Whether an error names one of the session's own components,
   * committed, carried, a draft's or not kept, or a component it does
   * not know.
   */
  namesComponent(error: string): boolean {
    if (/\bunknown component\b/.test(error)) {
      return true;
    }
    const names = new Set([
      ...Object.keys(this.#sourcesFor(undefined)),
      ...Object.keys(this.#carried),
      ...this.#unkept,
    ]);
    return [...names].some(
      (name) =>
        isComponentName(name) &&
        new RegExp(`(?<![\\w$])${escapeRegExp(name)}(?![\\w$])`).test(error),
    );
  }

  /**
   * An unknown component's error, with why: a draft holds it, which
   * commits it with its own beat, or a refused call sent it, which kept
   * nothing.
   */
  #whyUnknown(error: string): string {
    const found = /uses unknown component "([^"]+)"/.exec(error);
    const name = found?.[1];
    if (
      name === undefined ||
      name in this.#carried ||
      name in this.#sourcesFor(undefined)
    ) {
      return error;
    }
    const by = this.#draftHolding(name);
    if (by !== undefined) {
      return `${error}: ${name} is draft ${by.id}'s own, and a draft's components commit only with it, so no other beat has it; commit ${by.id} with {"commit": "${by.id}"}, or send ${name}'s whole source in "library"`;
    }
    if (!this.#unkept.has(name)) {
      return error;
    }
    return `${error}: the call that sent ${name} was refused, and a refused call keeps nothing, so ${name} was not kept; it is neither committed nor carried, so send its whole source in "library"`;
  }

  /**
   * A library edit's error, with why when it names a component that a
   * draft holds, whose edits go beside that draft's id, or that a
   * refused call sent, which kept nothing.
   */
  #editsWhy(error: string): string {
    const name = /^library\.([\w$]+): edits change/.exec(error)?.[1];
    if (name === undefined) {
      return error;
    }
    const by = this.#draftHolding(name);
    if (by !== undefined) {
      return `${error} (draft ${by.id} holds a ${name} of its own: {"draft": "${by.id}", "library": {"${name}": {"edits": [...]}}} changes that one)`;
    }
    return this.#unkept.has(name)
      ? `${error} (the call that sent ${name} before was refused, and a refused call keeps nothing)`
      : error;
  }

  /**
   * The components a beat's edits apply to: those of the version the
   * replaced beat rendered with, or of the latest when appending.
   */
  #sourcesFor(replace: string | undefined): Readonly<Record<string, string>> {
    const entry =
      replace === undefined
        ? this.record.beats.at(-1)
        : this.record.beats.find((b) => b.id === replace);
    return this.record.libraries[(entry?.library ?? 0) - 1]?.sources ?? {};
  }

  /** A library version's components, whether stored or only planned. */
  #libraryOf(version: number, fresh: readonly Fresh[]): Library {
    return (
      fresh.find((f) => f.version.version === version)?.library ??
      this.library(version)
    );
  }

  /** The library versions an engine job may name, planned ones included. */
  #jobLibraries(fresh: readonly Fresh[] = []): Libraries {
    return {
      library: (version) => this.#libraryOf(version, fresh),
      compiled: (version) =>
        runnable(
          (
            fresh.find((f) => f.version.version === version)?.version ??
            this.#stored(version)
          ).compiled,
          this.dataJson,
        ),
      latest: () =>
        Math.max(
          this.record.libraries.length,
          ...fresh.map((f) => f.version.version),
        ),
    };
  }

  /** The first `count` committed beats, as a draw job places moments. */
  #chapters(count: number): JobChapter[] {
    return this.record.beats.slice(0, count).map((entry) => ({
      id: entry.id,
      beat: entry.beat,
      library: entry.library,
      lines: entry.lines,
      ...(entry.audience === undefined ? {} : { audience: entry.audience }),
    }));
  }

  /**
   * Draws tiles of committed beats as SVG, given every beat up to the
   * latest one a moment tile is placed in.
   */
  #draw(
    tiles: readonly DrawTile[],
    layout: {
      readonly width: number;
      readonly columns?: number;
      readonly parts?: readonly string[];
      readonly light?: boolean;
      readonly region?: Region;
    },
  ): Promise<Drawing> {
    const reach = Math.max(
      0,
      ...tiles.map((t) => ("chapter" in t ? t.chapter + 1 : 0)),
    );
    const job: DrawJob = {
      ...(reach === 0 ? {} : { chapters: this.#chapters(reach) }),
      tiles,
      ...layout,
      images: this.images(),
    };
    return this.#engine.draw(job, this.#jobLibraries());
  }

  async #submit(
    sent: unknown,
    o: {
      /** Given the beat as a draft keeps it, once its edits apply. */
      readonly resolved?: (beat: Record<string, unknown>) => void;
      /** The draft this beat is, which its commit may not add warnings to. */
      readonly draft?: Committing;
    } = {},
  ): Promise<SubmitResult> {
    const patched = await this.#unpatch(sent);
    if ("errors" in patched) {
      return rejected(patched.errors);
    }
    const whole = patched.input;
    const taken = await this.#takeImages(whole);
    if ("errors" in taken) {
      return rejected([...taken.errors]);
    }
    const input = taken.input;
    const plan = await this.#plan(input, {
      resolved: (library) => {
        if (isPlainObject(whole)) {
          o.resolved?.(draftBody(whole, library));
        }
      },
    });
    if (!plan.ok) {
      return plan;
    }
    // A series it asks for that cannot be rejects it whole, before
    // anything is made; what it can do is done once it is stored.
    const series = await this.#weighSeries(input);
    if ("errors" in series) {
      return rejected([...series.errors]);
    }
    // A draft commits only if its commit brings no warning the draft did
    // not show: warnings never stop a beat, but a draft stands for what
    // it showed, and a commit must not be the first to show one. Edits
    // beside its id, or a story changed under it, may bring one; then the
    // draft keeps the beat as it now is (#refusedCommit), and its id
    // alone commits it once its warnings are seen.
    const d = o.draft;
    if (d !== undefined) {
      const now = [...plan.warnings, ...series.warnings];
      const seen = new Set(d.was.warnings.map(warningKey));
      const fresh = now.filter((w) => !seen.has(warningKey(w)));
      if (fresh.length > 0) {
        const what =
          d.edits > 0
            ? `what this call changed`
            : d.since !== undefined
              ? `the story as it now is (${d.since} since draft ${d.was.id} was checked)`
              : `committing it`;
        const result: Rejected = {
          ok: false,
          errors: [
            `commit: ${what} brings ${fresh.length === 1 ? "a warning" : `${fresh.length} warnings`} draft ${d.was.id} did not show, so nothing was committed: ${fresh.map((w) => `"${w}"`).join("; ")}. Draft ${d.was.id} now holds the beat as it is${d.edits > 0 ? `, this call's edits applied, so never send them again` : ""}: {"commit": "${d.was.id}"} alone commits it with ${fresh.length === 1 ? "this warning" : "these warnings"}, or "edits" beside it fix it first`,
          ],
          warnings: now,
        };
        this.#heldBack.add(result);
        return result;
      }
    }
    this.#seriesPlan = series.plan ?? undefined;
    this.#seriesDone = undefined;
    // From here the beat is made in memory, its story, components and
    // all, and the beat's one save stores the whole of it. A save that
    // fails, or anything before it, takes every part back out, so a
    // beat that is not committed leaves nothing, in memory or stored.
    const was = this.#kept();
    let named: Named;
    let result: SubmitResult;
    try {
      for (const f of plan.fresh) {
        this.record.libraries.push(f.version);
        this.#libraries.set(f.version.version, f.library);
      }
      // The beat took every carried component it did not name, and
      // what it sets holds to the latest beat, so what the latest beat
      // now has is no longer carried, nor is one it named, edited or
      // dropped: the beat committed its own.
      const own = Object.keys(plan.beat.library ?? {});
      const latest =
        plan.replaced === undefined
          ? plan.version
          : (plan.later.at(-1)?.library ?? plan.version);
      const now =
        plan.fresh.find((f) => f.version.version === latest)?.version.sources ??
        this.record.libraries[latest - 1]?.sources ??
        {};
      this.#carried = Object.fromEntries(
        Object.entries(this.#carried).filter(
          ([name, source]) =>
            source !== now[name] &&
            !own.includes(name) &&
            !plan.dropped.includes(name),
        ),
      );
      for (const name of Object.keys(now)) {
        this.#unkept.delete(name);
      }
      // The story is named first, so the readout the commit returns
      // shows the title, description and poster this beat set.
      named = this.#name(
        input,
        plan.replaced?.id ?? `b${this.record.beats.length + 1}`,
      );
      result =
        plan.replaced === undefined
          ? await this.#append(plan)
          : await this.#replace(plan, plan.replaced);
    } catch (err) {
      if (this.#landed === undefined) {
        this.#restore(was);
      }
      throw err;
    } finally {
      this.#seriesPlan = undefined;
    }
    // Set by #seriesAfter, which the commit above awaited.
    const done = this.#seriesDone as SeriesDone | undefined;
    this.#seriesDone = undefined;
    // Committed; nothing from here on fails the answer. Viewers learn
    // the story's new name, and its restamped beats, now it is stored.
    // Every other beat was restamped, told to the new audience or
    // closing on the sources card or not, and views take them again;
    // the beat itself they were sent as it committed. Stored already,
    // so a viewer not told is only a fault.
    const own = result.ok ? result.beat : undefined;
    const restamped =
      named.retold || named.carded
        ? this.record.beats.filter((e) => e.id !== own)
        : [];
    if (restamped.length > 0) {
      try {
        const versions = new Set(restamped.map((e) => e.library));
        this.host.channel.broadcast({
          type: "replace",
          entries: restamped,
          libraries: [...versions].map((v) => this.served(this.#stored(v))),
        });
      } catch (err) {
        this.#fault("telling viewers the restamped beats", err);
      }
    }
    if (named.story) {
      this.#announceStory();
    }
    // Lines a change to the lexicon or the audience took the audio
    // from are spoken again, alongside the new beat's own; no other.
    if (named.respeak || named.retold) {
      this.#narrateOwed().catch((err: unknown) =>
        this.#fault("narration", err),
      );
    }
    try {
      if (this.host.channel.viewers() === 0) {
        this.host
          .openViewer?.()
          .catch((err: unknown) => this.#fault("opening a viewer", err));
      }
    } catch (err) {
      this.#fault("opening a viewer", err);
    }
    if (!result.ok) {
      return result;
    }
    const warnings = [
      ...result.warnings,
      ...named.warnings,
      ...series.warnings,
      ...(done?.warnings ?? []),
    ];
    const notes = [
      ...(result.notes ?? []),
      ...taken.notes,
      ...(done?.notes ?? []),
    ];
    return {
      ...result,
      warnings,
      ...(notes.length === 0 ? {} : { notes }),
    };
  }

  /**
   * Weighs a beat's "story": {"series"} against the person's series,
   * changing nothing: what it would do, or why it cannot be.
   */
  async #weighSeries(input: unknown): Promise<SeriesWeighed> {
    const asked = seriesAsk(
      (input as { story?: { series?: unknown } } | null)?.story?.series,
    );
    return asked === undefined
      ? { plan: null, warnings: [] }
      : planSeries(this.host.series, this.record.id, asked);
  }

  /**
   * Does what the beat in hand's "story": {"series"} asked, once the
   * beat is stored and before its readout, which says where the story
   * stands. A failure here never undoes the beat: it is a fault the
   * answer names (AFTER_COMMIT.series).
   */
  async #seriesAfter(faults: string[]): Promise<void> {
    const plan = this.#seriesPlan;
    this.#seriesPlan = undefined;
    const keeper = this.host.series;
    if (plan === undefined || keeper === undefined) {
      return;
    }
    try {
      if (this.host.faults?.includes("series") === true) {
        throw new Error("a fault made on purpose in series");
      }
      this.#seriesDone = await applySeries(keeper, this.record.id, plan);
    } catch (err) {
      this.#fault("series", err);
      faults.push(AFTER_COMMIT.series);
    }
  }

  /**
   * One step after a change is stored, which must not undo what the
   * store says: a step that fails is logged, and named in `faults` for
   * the model, and the rest go on. The host's `faults` makes a step
   * fail on purpose, for the tests.
   */
  #after(
    faults: string[],
    name: keyof typeof AFTER_COMMIT,
    step: () => void,
  ): void {
    try {
      if (this.host.faults?.includes(name) === true) {
        throw new Error(`a fault made on purpose in ${name}`);
      }
      step();
    } catch (err) {
      this.#fault(name, err);
      faults.push(AFTER_COMMIT[name]);
    }
  }

  /**
   * A change's readout, and the faults it says it has, as an answer
   * carries them: what the change did, unless `full` (#179).
   */
  async #answer(
    faults: readonly string[],
    full = false,
  ): Promise<{ snapshot: string; faults?: readonly string[] }> {
    const snapshot = await this.#readout({ full, changes: true });
    const all = [
      ...faults,
      ...unreadParts(snapshot).map((p) => `the readout's ${p}`),
    ];
    return all.length === 0 ? { snapshot } : { snapshot, faults: all };
  }

  /**
   * Records what failed in VizMode, stack and all, on the server's
   * error log, for its developers; the model is told apart, in words.
   */
  #fault(what: string, err: unknown): void {
    recordFault(
      this.host,
      faultLine(`fault in ${this.record.id}: ${what}`, err),
    );
  }

  /**
   * The answer for VizMode's own failure before a change was made: a
   * verdict written for the model (a BeatError) as it is, and anything
   * else as a sentence (failedBefore), its stack on the error log.
   */
  #failed(
    doing: "submit" | "draft" | "remove",
    err: unknown,
    beat?: string,
  ): Rejected & { fault?: true } {
    if (err instanceof BeatError) {
      return rejected([err.message]);
    }
    // Stopped at the engine's limit: the beat's size, not a fault.
    const limit = workLimitOf(err);
    if (limit !== undefined) {
      return rejected([limit.message]);
    }
    // A picture the renderer failed on, already on the error log: said
    // as #png wrote it, naming the picture and its region.
    if (err instanceof Undrawn) {
      return { ...rejected([err.message]), fault: true };
    }
    this.#fault(doing, err);
    return {
      ...rejected([failedBefore(doing, err instanceof NotStored, beat)]),
      fault: true,
    };
  }

  /**
   * What a beat's commit changes in memory before its save, as it
   * stands, for #restore to put back if the save fails: the story's
   * fields, the beats, the components, and the audio of every line, which
   * a change to the lexicon or the audience takes away.
   */
  #kept(): Kept {
    const r = this.record;
    return {
      story: {
        title: r.title,
        description: r.description,
        poster: r.poster,
        pronounce: r.pronounce,
        sources: r.sources,
        confidence: r.confidence,
        sourcesCard: r.sourcesCard,
        audience: r.audience,
        category: r.category,
      },
      beats: [...r.beats],
      libraries: r.libraries.length,
      carried: { ...this.#carried },
      audio: r.beats.flatMap((entry) =>
        entry.lines.flatMap((line) =>
          line.audio === undefined ? [] : [{ line, speech: speechOf(line) }],
        ),
      ),
    };
  }

  /** Puts back what #kept kept, for a beat that was not committed. */
  #restore(was: Kept): void {
    const r = this.record;
    for (const [key, value] of Object.entries(was.story)) {
      if (value === undefined) {
        delete (r as unknown as Record<string, unknown>)[key];
      } else {
        (r as unknown as Record<string, unknown>)[key] = value;
      }
    }
    r.beats = was.beats;
    for (const v of r.libraries.splice(was.libraries)) {
      this.#libraries.delete(v.version);
    }
    this.#carried = was.carried;
    for (const { line, speech } of was.audio) {
      if (line.audio === undefined) {
        putSpeech(line, speech);
      }
    }
  }

  /**
   * Sets the story's category as the person chose it, from wherever
   * they choose it: the site's share sheet, or `vizmode category`. The
   * model's "story": {"category"} never changes it afterward.
   */
  setCategory(id: CategoryId): Promise<void> {
    const run = this.#queue.then(async () => {
      if (!isCategoryId(id)) {
        throw new Error(
          `not a category: ${JSON.stringify(id)}; one of ${CATEGORY_IDS.join(", ")}`,
        );
      }
      const was = this.record.category;
      this.record.category = { id, by: "person" };
      try {
        await this.host.store.save(this.record);
      } catch (err) {
        // Not stored, so not chosen: the record goes back to what is.
        if (was === undefined) {
          delete this.record.category;
        } else {
          this.record.category = was;
        }
        throw err;
      }
      this.#announceStory();
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /**
   * Names the story as the person chose, from wherever they name it:
   * the site's Rename, or `vizmode name`. A field given, and changed,
   * is theirs from now on, and the model's "story" never changes it
   * afterward; given empty, it is gone, and the model's to name again;
   * left out, or given as it stands, it stays as it was, and whose.
   * Refused, changing nothing, past the limits a beat has (naming.ts).
   * Says whether anything changed; viewers, and whatever lists the
   * story, are told of a change once it is stored.
   */
  rename(name: StoryName): Promise<boolean> {
    const run = this.#queue.then(async () => {
      const problems = nameProblems(name);
      if (problems.length > 0) {
        throw new Error(problems.join(" "));
      }
      const r = this.record;
      const was = {
        title: r.title,
        description: r.description,
        named: r.named,
      };
      const named = new Set(r.named);
      let changed = false;
      for (const field of ["title", "description"] as const) {
        const asked = name[field];
        const given =
          typeof asked === "string" ? withoutControls(asked).trim() : undefined;
        if (given === undefined || given === (r[field] ?? "")) {
          continue;
        }
        changed = true;
        if (given === "") {
          delete r[field];
          named.delete(field);
        } else {
          r[field] = given;
          named.add(field);
        }
      }
      if (!changed) {
        return false;
      }
      const fields = (["title", "description"] as const).filter((f) =>
        named.has(f),
      );
      if (fields.length === 0) {
        delete r.named;
      } else {
        r.named = fields;
      }
      try {
        await this.host.store.save(r);
      } catch (err) {
        // Not stored, so not named: the record goes back to what is.
        for (const [key, value] of Object.entries(was)) {
          if (value === undefined) {
            delete (r as unknown as Record<string, unknown>)[key];
          } else {
            (r as unknown as Record<string, unknown>)[key] = value;
          }
        }
        throw err;
      }
      this.#announceStory();
      return true;
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /**
   * How long the story plays straight through, in seconds, with the
   * narration timing known so far. It draws nothing.
   */
  duration(): Promise<number> {
    return this.#folding(() => storyTimeline(this.#timeline()).total);
  }

  /** Tells viewers, and whoever lists the story, of its name. */
  #announceStory(): void {
    // After the name is stored: a viewer not told keeps the old one
    // until it reloads, and nothing that was stored reads as failed.
    try {
      this.host.channel.broadcast({
        type: "story",
        ...(this.record.title === undefined
          ? {}
          : { title: this.record.title }),
        ...(this.record.description === undefined
          ? {}
          : { description: this.record.description }),
      });
    } catch (err) {
      this.#fault("telling viewers the story's name", err);
    }
  }

  /**
   * Takes the story's name, description, category, poster and lexicon
   * from a beat being committed, which may carry them on any commit,
   * appended or replacing. In memory only: the beat's own save stores
   * them with it, and #submit takes them back out if it fails. Says
   * whether the beat had a story to take, whether committed lines must
   * be spoken again, and warns where the beat asked for what the
   * person decided otherwise: a title, description or category the
   * person chose stays theirs.
   */
  #name(input: unknown, committed: string): Named {
    const story = (
      input as {
        story?: {
          title?: string;
          description?: string;
          category?: CategoryId;
          pronounce?: Record<string, string | null>;
          sourcesCard?: boolean;
        };
      }
    ).story;
    const warnings: string[] = [];
    if (story === undefined) {
      return {
        story: false,
        respeak: false,
        retold: false,
        carded: false,
        warnings,
      };
    }
    const respeak =
      story.pronounce !== undefined && this.#pronounce(story.pronounce);
    const sources = sourceChanges(input);
    if (Object.keys(sources).length > 0) {
      this.record.sources = withSources(this.record.sources, sources);
    }
    const confidence = confidenceOf(input);
    if (confidence === "reported") {
      delete this.record.confidence;
    } else if (confidence !== undefined) {
      this.record.confidence = confidence;
    }
    const carded =
      story.sourcesCard !== undefined &&
      story.sourcesCard !== (this.record.sourcesCard === true) &&
      this.#card(story.sourcesCard);
    const audience = audienceOf(input);
    const retold =
      audience !== undefined &&
      audience !== (this.record.audience ?? "general") &&
      this.#retell(audience);
    const poster = posterOf(input);
    if (poster !== undefined) {
      this.record.poster = {
        beat: poster.beat ?? committed,
        ...(poster.at === undefined ? {} : { at: poster.at }),
      };
    }
    // A title or description the person set stays theirs.
    const named = this.record.named ?? [];
    if (story.title !== undefined) {
      const title = withoutControls(story.title).trim();
      if (!named.includes("title")) {
        this.record.title = title;
      } else if (title !== this.record.title) {
        warnings.push(
          `story.title: the user named this story "${this.record.title}", so it stays; leave "title" out from now on`,
        );
      }
    }
    if (story.description !== undefined) {
      const description = withoutControls(story.description).trim();
      if (!named.includes("description")) {
        this.record.description = description;
      } else if (description !== this.record.description) {
        warnings.push(
          `story.description: the user wrote this story's description, so it stays; leave "description" out from now on`,
        );
      }
    }
    const chosen = this.record.category;
    if (story.category !== undefined) {
      if (chosen?.by !== "person") {
        this.record.category = { id: story.category, by: "model" };
      } else if (chosen.id !== story.category) {
        warnings.push(
          `story.category: the user chose "${chosen.id}" for this story, so it stays; leave "category" out from now on`,
        );
      }
    }
    return { story: true, respeak, retold, carded, warnings };
  }

  /**
   * Closes the story on a card of its sources, or no longer: every
   * committed beat is restamped, so whichever a view ends on says so.
   */
  #card(on: boolean): boolean {
    if (on) {
      this.record.sourcesCard = true;
    } else {
      delete this.record.sourcesCard;
    }
    this.record.beats = this.record.beats.map((entry) => {
      const { sourcesCard: _, ...rest } = entry;
      return { ...rest, ...this.#cardNow() };
    });
    return true;
  }

  /**
   * Tells the whole story to another audience: every committed beat is
   * restamped with it, and where the voice's speed changes with it, its
   * lines lose their audio to be spoken again once the beat that
   * changed it commits (#submit), as a change to the lexicon does. Says
   * whether any line lost its audio.
   */
  #retell(audience: Audience): boolean {
    const before = audienceSettings(this.record.audience).speed;
    if (audience === "general") {
      delete this.record.audience;
    } else {
      this.record.audience = audience;
    }
    const respeak = audienceSettings(audience).speed !== before;
    let cleared = false;
    this.record.beats = this.record.beats.map((entry) => {
      if (respeak) {
        for (const line of entry.lines) {
          if (line.audio !== undefined) {
            clearSpeech(line);
            this.#owed.add(line);
            cleared = true;
          }
        }
      }
      const { audience: _, ...rest } = entry;
      return { ...rest, ...this.#audienceNow() };
    });
    return cleared;
  }

  /**
   * Changes the story's lexicon. A committed line whose spoken form
   * changes with it loses its audio, to be spoken again once the beat
   * that changed it commits (#submit); every other line keeps its own.
   * Says whether any line lost its audio.
   */
  #pronounce(changes: Readonly<Record<string, string | null>>): boolean {
    const before = this.record.pronounce ?? {};
    const after = withLexicon(before, changes);
    this.record.pronounce = after;
    const voice = this.#pronunciation();
    let cleared = false;
    for (const entry of this.record.beats) {
      for (const line of entry.lines) {
        if (
          line.audio !== undefined &&
          spokenForm(writtenOf(line), before, voice).text !==
            spokenForm(writtenOf(line), after, voice).text
        ) {
          clearSpeech(line);
          this.#owed.add(line);
          cleared = true;
        }
      }
    }
    return cleared;
  }

  /**
   * The lines of a beat that the voice says otherwise than they read,
   * by the story's lexicon with a beat's changes to it, each as said:
   * `l2: "ver-sin-jet-or-ix rallied Gaul."`.
   */
  #spokenLines(lines: readonly Line[], input: unknown): string[] {
    const changes = (
      input as { story?: { pronounce?: Record<string, string | null> } }
    ).story?.pronounce;
    const lexicon = withLexicon(this.record.pronounce, changes);
    const voice = this.#pronunciation();
    return lines.flatMap((line) => {
      const said = spokenForm(writtenOf(line), lexicon, voice);
      const own = numbersReadByVoice(said.text);
      if (said.swaps.length === 0 && own.length === 0) {
        return [];
      }
      const numbers =
        own.length === 0
          ? ""
          : ` · the voice reads as it judges: ${own.join(", ")}`;
      return [`${line.id}: "${said.text}"${numbers}`];
    });
  }

  /**
   * Checks a story's poster as a beat names it: a committed beat, or the
   * one being committed (`own`, folded as `folded`), and a word of its
   * narration, as scene_frame's "at" takes one.
   */
  #checkPoster(
    poster: Poster | undefined,
    own: string,
    folded: Folded,
  ): string[] {
    if (poster === undefined) {
      return [];
    }
    const beat = poster.beat ?? own;
    let lines = folded.lines;
    if (beat !== own) {
      const index = this.record.beats.findIndex((b) => b.id === beat);
      if (index < 0) {
        return [
          `story.poster.beat: there is no beat "${beat}"; name a committed beat (${this.record.beats.map((b) => b.id).join(", ") || "none yet"}) or leave "beat" out for this one`,
        ];
      }
      lines = this.#fold(index).lines;
    }
    const at = poster.at;
    if (at === undefined || at === "start" || at === "end") {
      return [];
    }
    if (lines.length === 0) {
      return [
        `story.poster.at: ${beat} says nothing, so it has no word "${at}"; leave "at" out for its end`,
      ];
    }
    try {
      findBeatWord(at, lines);
      return [];
    } catch (err) {
      if (err instanceof BeatError) {
        return [`story.poster.at: ${err.message}`];
      }
      throw err;
    }
  }

  /**
   * The moment that stands for the story: the poster a beat named, while
   * its beat and word still exist, else the end of the latest beat. A
   * poster whose beat was taken back, or whose word a replacement no
   * longer says, falls back rather than fails.
   */
  poster():
    | { readonly beat: string; readonly at: string; readonly chosen: boolean }
    | undefined {
    const latest = this.record.beats.at(-1);
    if (latest === undefined) {
      return undefined;
    }
    const p = this.record.poster;
    const index =
      p === undefined
        ? -1
        : this.record.beats.findIndex((b) => b.id === p.beat);
    if (p === undefined || index < 0) {
      return { beat: latest.id, at: "end", chosen: false };
    }
    const at = p.at ?? "end";
    if (at !== "start" && at !== "end") {
      try {
        findBeatWord(at, this.#fold(index).lines);
      } catch {
        return { beat: p.beat, at: "end", chosen: true };
      }
    }
    return { beat: p.beat, at, chosen: true };
  }

  /**
   * The story's poster, drawn: dark, as the scene is authored, or, with
   * `light`, as a light theme shows it, for a light page.
   */
  async posterFrame(
    width?: number,
    options: { readonly light?: boolean } = {},
  ): Promise<Still> {
    const p = this.poster();
    if (p === undefined) {
      throw new Error("the story has no beats yet, so it has no poster");
    }
    // A beat's end is its frame with no moment named, which is labeled
    // as its end rather than as a word.
    return this.frame({
      beat: p.beat,
      ...(p.at === "end" ? {} : { at: p.at }),
      ...(width === undefined ? {} : { width }),
      ...(options.light === true ? { light: true } : {}),
    });
  }

  /** The session's pictures as the evaluator reads them. */
  images(): ImageTable {
    return imageTable(this.record.images);
  }

  /** The audience a beat committed now is told to, unless a general one. */
  #audienceNow(): { audience?: Audience } {
    const audience = this.record.audience;
    return audience === undefined ? {} : { audience };
  }

  /** Whether a beat committed now closes the story on its sources card. */
  #cardNow(): { sourcesCard?: true } {
    return this.record.sourcesCard === true ? { sourcesCard: true } : {};
  }

  /** The sources a beat committed now carries, when the story has any. */
  #sourcesNow(): { sources?: Sources } {
    const sources = this.record.sources;
    return sources === undefined || Object.keys(sources).length === 0
      ? {}
      : { sources: { ...sources } };
  }

  /** The pictures a beat committed now carries, when there are any. */
  #imagesNow(): { images?: ImageTable } {
    const images = this.images();
    return Object.keys(images).length === 0 ? {} : { images };
  }

  /**
   * Adds a picture to the session under a name, from its bytes: checked
   * (images.ts), stored as an asset by a digest of its bytes, and
   * recorded. A name already taken is given the new picture, which
   * later views show; the old bytes stay for the beats that showed them
   * until they are drawn again. Throws an Error that says what is wrong
   * with the picture, in words for whoever gave it.
   */
  async addImage(
    name: string,
    bytes: Uint8Array,
    from: string,
  ): Promise<ImageEntry> {
    if (name.trim() === "" || /\s/.test(name)) {
      throw new Error(
        `"${name}" cannot name a picture: use a word or two joined by dashes, such as "my-dog"`,
      );
    }
    const checked = await checkedPicture(bytes);
    if ("error" in checked) {
      throw new Error(`${from}: ${checked.error}`);
    }
    return this.#storeImage(name, bytes, from, checked);
  }

  /** Stores a checked picture's bytes, if new, and records it by name. */
  async #storeImage(
    name: string,
    bytes: Uint8Array,
    from: string,
    checked: CheckedPicture,
  ): Promise<ImageEntry> {
    if ((await this.host.store.getAsset(checked.key)) === null) {
      await this.host.store.putAsset(checked.key, bytes, checked.type);
    }
    const entry: ImageEntry = {
      key: checked.key,
      type: checked.type,
      width: checked.width,
      height: checked.height,
      bytes: bytes.length,
      from,
      added: new Date().toISOString(),
    };
    (this.record.images ??= {})[name] = entry;
    await this.host.store.save(this.record);
    return entry;
  }

  /**
   * Stores a picture given as data under a name, for scene_picture: an
   * image another tool returned, as MCP's image content gives it, or a
   * data: URL. It is checked as every picture is. A name the story holds
   * is given the new picture only while no committed beat shows it,
   * since a beat that shows it must go on showing what it showed. The
   * same picture under the same name again changes nothing. Where
   * pictures are metered, a new one is admitted first (Host.admitPicture).
   */
  storePicture(name: string, image: unknown): Promise<StoredPicture> {
    const run = this.#queue.then(() => this.#storePicture(name, image));
    this.#queue = run.catch(() => undefined);
    return run;
  }

  async #storePicture(name: string, image: unknown): Promise<StoredPicture> {
    const problem = imageNameProblem(name);
    if (problem !== null) {
      return { ok: false, error: `name: ${problem}` };
    }
    const bytes = imageContentBytes(image);
    if ("error" in bytes) {
      return { ok: false, error: `image: ${bytes.error}` };
    }
    const checked = await checkedPicture(bytes);
    if ("error" in checked) {
      return { ok: false, error: `image: ${checked.error}` };
    }
    const had = this.record.images?.[name];
    if (had !== undefined && had.key === checked.key) {
      return { ok: true, name, entry: had, held: true, replaced: false };
    }
    if (had !== undefined) {
      const shown = this.#showing(name);
      if (shown !== undefined) {
        return {
          ok: false,
          error: `name: ${shown} shows the picture "${name}", so the name keeps that picture; give this one another name`,
        };
      }
    }
    const refused = (await this.host.admitPicture?.()) ?? null;
    if (refused !== null) {
      return { ok: false, error: refused };
    }
    const entry = await this.#storeImage(name, bytes, "data", checked);
    return { ok: true, name, entry, held: false, replaced: had !== undefined };
  }

  /** The first committed beat whose steps show the picture by this name. */
  #showing(name: string): string | undefined {
    return this.record.beats.find(
      (b) => imageSrcs(b.beat, (src) => src === name).length > 0,
    )?.id;
  }

  /**
   * Stores a picture read from a file or given as data, under `base` or,
   * when another picture has that name, `base-2` and on: never in place
   * of one. The same picture from the same place again is the name it
   * has. Throws an Error in words for Claude when it is no picture, or,
   * if `admit`, when the host does not admit another now.
   */
  async #keepImage(
    base: (hex: string) => string,
    bytes: Uint8Array,
    from: string,
    admit: boolean,
  ): Promise<string> {
    const checked = await checkedPicture(bytes);
    if ("error" in checked) {
      throw new Error(checked.error);
    }
    for (const [name, e] of Object.entries(this.record.images ?? {})) {
      // Never a name that is an address, as a story stored a fetched
      // picture under once (#heldUnder).
      if (e.key === checked.key && e.from === from && !isImageUrl(name)) {
        return name;
      }
    }
    const first = base(checked.hex);
    let name = first;
    for (let n = 2; this.record.images?.[name] !== undefined; n++) {
      name = `${first}-${n}`;
    }
    if (admit) {
      const refused = (await this.host.admitPicture?.()) ?? null;
      if (refused !== null) {
        throw new Error(refused);
      }
    }
    await this.#storeImage(name, bytes, from, checked);
    return name;
  }

  /**
   * The picture the story holds under the address `src` itself, as a
   * story stored a fetched picture before pictures were always named. A
   * story keeps such a picture as it is, for the beats that show it by
   * its address; when the address no longer answers, its bytes stand in
   * for a beat that gives that address again.
   */
  #heldUnder(src: string): ImageEntry | undefined {
    for (const [name, e] of Object.entries(this.record.images ?? {})) {
      if (e.from === src && isImageUrl(name)) {
        return e;
      }
    }
    return undefined;
  }

  /**
   * Takes in the pictures a beat gives by address, before the beat is
   * checked, so its Image nodes draw: fetches the https ones, reads the
   * file: ones from the person's computer where the host can
   * (Host.imageFiles), and decodes the data: ones. Every submission
   * resolves its sources then, and every picture is stored with the
   * story under a name, never kept as a reference to where it came
   * from: the same bytes from the same place keep the name they have,
   * and changed ones are a new picture. The beat comes back naming
   * each, with a note for Claude of each. Each failure is a line for
   * Claude naming the address, what went wrong, and what this host
   * takes instead; a data: URL is never said back. More than
   * MAX_IMAGE_FETCHES addresses to fetch or read in one call take none.
   */
  async #takeImages(
    input: unknown,
  ): Promise<
    | { readonly input: unknown; readonly notes: readonly string[] }
    | { readonly errors: readonly string[] }
  > {
    const given = imageUrls(input);
    const files = this.host.imageFiles;
    const how = pictureHow(pictureReach(this.host));
    const wanted = given.filter(
      (src) =>
        addressKind(src) === "web" ||
        (addressKind(src) === "file" && files !== undefined),
    );
    if (wanted.length > MAX_IMAGE_FETCHES) {
      return {
        errors: [
          `this call gives ${wanted.length} pictures by address to fetch or read, and one call takes at most ${MAX_IMAGE_FETCHES}, so none was taken: show the first ${MAX_IMAGE_FETCHES} in this beat and the rest in the next (${wanted.slice(MAX_IMAGE_FETCHES).join(", ")})`,
        ],
      };
    }
    const errors: string[] = [];
    const names = new Map<string, string>();
    const notes: string[] = [];
    for (const src of given) {
      const kind = addressKind(src);
      if (kind === "web") {
        // Resolved now, as every source a submission gives is: fetched
        // and stored, and the beat names what was stored. The same bytes
        // from the same address keep the name they have; changed ones
        // are a new picture, and the beats committed before keep theirs.
        const fetcher = this.host.images;
        let bytes: Uint8Array | undefined;
        let failure: string | undefined;
        if (fetcher === undefined) {
          failure = "this server fetches no pictures";
        } else {
          try {
            bytes = await fetcher.fetch(src);
          } catch (err) {
            failure = (err as Error).message.replace(`${src}: `, "");
          }
        }
        // A beat stored before pictures were named gives its address
        // again when committed again: what the story holds under that
        // address stands in if the address no longer answers.
        const held = this.#heldUnder(src);
        if (bytes === undefined && held !== undefined) {
          bytes = (await this.host.store.getAsset(held.key))?.bytes;
        }
        if (bytes === undefined) {
          errors.push(
            fetcher === undefined
              ? `the picture ${src} cannot be fetched here: this server fetches nothing from the web, so send the picture as data instead. What works here: ${how}`
              : `the picture ${src} could not be used: ${failure ?? "it was not found"}. What works here: ${how}`,
          );
          continue;
        }
        try {
          const name = await this.#keepImage(
            () => fileImageName(src),
            bytes,
            src,
            false,
          );
          names.set(src, name);
          notes.push(
            `the picture ${src} is stored as "${name}", and the beat names it so`,
          );
        } catch (err) {
          errors.push(
            `the picture ${src} could not be used: ${(err as Error).message}. What works here: ${how}`,
          );
        }
      } else if (kind === "file") {
        if (files === undefined) {
          errors.push(
            `the picture ${src} cannot be used: this server can't read your computer; give ${this.host.images === undefined ? "its data, as a data: URL or with scene_picture" : "the picture's https address, or its data with scene_picture"}`,
          );
          continue;
        }
        const problem = fileAddressProblem(src);
        if (problem !== null) {
          errors.push(
            `the picture ${src} could not be used: ${problem}. What works here: ${how}`,
          );
          continue;
        }
        try {
          const file = await files.read(src);
          const name = await this.#keepImage(
            () => fileImageName(src),
            file.bytes,
            file.path,
            false,
          );
          names.set(src, name);
          notes.push(
            `the picture ${src} is stored as "${name}", and the beat names it so`,
          );
        } catch (err) {
          errors.push(
            `the picture ${src} could not be used: ${(err as Error).message}. What works here: ${how}`,
          );
        }
      } else if (kind === "data") {
        const label = `the picture given as ${dataLabel(src)}`;
        const bytes = dataUrlBytes(src);
        if ("error" in bytes) {
          errors.push(
            `${label} could not be used: ${bytes.error}. What works here: ${how}`,
          );
          continue;
        }
        try {
          const name = await this.#keepImage(
            dataImageName,
            bytes,
            "data",
            true,
          );
          names.set(src, name);
          notes.push(
            `${label} is stored as "${name}", and the beat names it so`,
          );
        } catch (err) {
          errors.push(
            `${label} could not be used: ${(err as Error).message}. What works here: ${how}`,
          );
        }
      }
    }
    return errors.length > 0
      ? { errors }
      : { input: renameSrcs(input, names), notes };
  }

  /**
   * Rasterizes a drawing an engine made, with the pictures it refers
   * to by key put in as data: URLs, which resvg reads in place. Where
   * the renderer fails on it, the call goes on, and the model is told
   * `what` could not be drawn and the `region` it showed (Undrawn); the
   * renderer's own words go to the error log.
   */
  async #png(svg: string, what: string, region?: Region): Promise<Uint8Array> {
    let drawn = svg;
    if (svg.includes(ASSET_HREF)) {
      const hrefs = await this.imageHrefs();
      drawn = svg.replace(
        new RegExp(`${ASSET_HREF}([\\w.-]+)`, "g"),
        (whole, key: string) => hrefs(key) ?? whole,
      );
    }
    try {
      return await this.host.rasterizer.png(drawn);
    } catch (err) {
      const limit = workLimitOf(err);
      if (limit !== undefined) {
        throw limit;
      }
      this.#fault(`drawing ${what}`, err);
      throw new Undrawn(undrawn(what, region), { cause: err });
    }
  }

  /**
   * Where a server-side picture finds each image: its bytes as a data:
   * URL, read once and kept, for frames rasterized here.
   */
  async imageHrefs(): Promise<(key: string) => string | undefined> {
    for (const e of Object.values(this.record.images ?? {})) {
      if (!this.#hrefs.has(e.key)) {
        const asset = await this.host.store.getAsset(e.key);
        if (asset !== null) {
          this.#hrefs.set(
            e.key,
            `data:${asset.type};base64,${base64(asset.bytes)}`,
          );
        }
      }
    }
    return (key) => this.#hrefs.get(key);
  }

  async #append(plan: Plan): Promise<SubmitResult> {
    const entry: BeatEntry = {
      id: `b${this.record.beats.length + 1}`,
      beat: plan.beat,
      library: plan.version,
      scene: plan.folded.end.name,
      committed: new Date().toISOString(),
      lines: plan.folded.lines.map(lineEntry),
      ...(plan.standard === undefined ? {} : { standardProps: plan.standard }),
      ...this.#imagesNow(),
      ...this.#sourcesNow(),
      ...this.#cardNow(),
      ...this.#audienceNow(),
      ...this.#reply(),
    };
    // The earlier beats its components reach go to their new versions
    // first, their lines the same objects, so narration still being
    // made for them lands; they keep their commit time, as a replaced
    // beat's later ones do.
    const beats = this.record.beats;
    const was = [...beats];
    const upgraded = plan.upgraded.map((u) => {
      const k = beats.findIndex((b) => b.id === u.id);
      const now: BeatEntry = {
        ...beats[k]!,
        ...(u.beat === undefined ? {} : { beat: u.beat }),
        library: u.library,
        scene: u.scene,
      };
      beats[k] = now;
      return now;
    });
    beats.push(entry);
    // Its lines are on their way from the moment anything can read the
    // beat: a view reading the state while it is stored waits for them.
    this.#claim(entry);
    try {
      await this.host.store.save(this.record);
    } catch (err) {
      // Not stored, so not committed: the record goes back to what is.
      beats.splice(0, beats.length, ...was);
      this.#unclaim(entry);
      throw new NotStored(err);
    }
    this.#landed = entry.id;
    const faults: string[] = [];
    await this.#seriesAfter(faults);
    this.#after(faults, "broadcast", () => {
      if (upgraded.length > 0) {
        const versions = new Set(upgraded.map((e) => e.library));
        this.host.channel.broadcast({
          type: "replace",
          entries: upgraded,
          libraries: [...versions].map((v) => this.served(this.#stored(v))),
        });
      }
      this.host.channel.broadcast({
        type: "beat",
        entry,
        library: this.served(this.#stored(entry.library)),
      });
    });
    this.#after(faults, "speech", () => {
      this.#speech.set(entry.id, this.#voice(entry));
      // A later commit is when lines that failed may get their voice.
      this.#voicePassing();
    });
    // Speech that never started leaves no line waiting.
    this.#unclaim(entry);
    return {
      ok: true,
      beat: entry.id,
      warnings: plan.warnings,
      ...(plan.notes.length === 0 ? {} : { notes: plan.notes }),
      ...(plan.reach === undefined ? {} : { reach: plan.reach }),
      ...(plan.taken.length === 0 ? {} : { carried: plan.taken }),
      // A story's first beat is the first readout a conversation that
      // went straight to scene_beat gets of it, so it is given in full.
      ...(await this.#answer(faults, this.record.beats.length === 1)),
    };
  }

  /**
   * A beat's speech, as the session keeps it to wait for: it never
   * fails, since a line whose speech fails shows captions (#speak), and
   * anything else that fails is logged.
   */
  #voice(entry: BeatEntry, ask?: SpeakAsk): Promise<void> {
    return this.#speak(entry, ask).catch((err: unknown) =>
      this.#fault(`speech for ${entry.id}`, err),
    );
  }

  /** Whether this version of a beat is still the story's. */
  #current(entry: BeatEntry): boolean {
    return this.record.beats.some(
      (b) => b.id === entry.id && b.committed === entry.committed,
    );
  }

  /**
   * Puts a planned replacement in place. It keeps the beat's id, so
   * views pinned to it and what the user did on it still point at the
   * right turn, and it takes the time of the edit as its commit time.
   */
  async #replace(plan: Plan, old: BeatEntry): Promise<SubmitResult> {
    // Narration still being made for the old version is waited for, so
    // the lines that stay the same keep their audio.
    await this.speech(old.id);
    const beats = this.record.beats;
    const was = { beats: [...beats], edits: this.record.edits?.length };
    const committed = new Date().toISOString();
    const entry: BeatEntry = {
      id: old.id,
      beat: plan.beat,
      library: plan.version,
      scene: plan.folded.end.name,
      committed,
      lines: keepSpeech(old.lines, plan.folded.lines),
      ...(plan.standard === undefined ? {} : { standardProps: plan.standard }),
      ...this.#imagesNow(),
      ...this.#sourcesNow(),
      ...this.#cardNow(),
      ...this.#audienceNow(),
      ...this.#reply(),
    };
    beats[plan.index] = entry;
    // As for a beat added, its new lines are on their way at once.
    this.#claim(entry);
    const changed = [entry];
    for (const later of plan.later) {
      const k = beats.findIndex((b) => b.id === later.id);
      const was = beats[k]!;
      if (
        was.library !== later.library ||
        was.scene !== later.scene ||
        later.beat !== undefined
      ) {
        // The beat as committed, with the version and scene the edit
        // leaves it, and without its copies of what the edit set. Its
        // lines stay the same objects, so narration still being made
        // for them lands.
        const now = {
          ...was,
          ...(later.beat === undefined ? {} : { beat: later.beat }),
          library: later.library,
          scene: later.scene,
        };
        beats[k] = now;
        changed.push(now);
      }
    }
    (this.record.edits ??= []).push({
      beat: entry.id,
      kind: "replace",
      at: committed,
    });
    try {
      await this.host.store.save(this.record);
    } catch (err) {
      // Not stored, so not committed: the record goes back to what is.
      beats.splice(0, beats.length, ...was.beats);
      if (was.edits === undefined) {
        delete this.record.edits;
      } else {
        this.record.edits.length = was.edits;
      }
      this.#unclaim(entry);
      throw new NotStored(err);
    }
    this.#landed = entry.id;
    const faults: string[] = [];
    await this.#seriesAfter(faults);
    this.#after(faults, "broadcast", () => {
      const versions = new Set(changed.map((e) => e.library));
      this.host.channel.broadcast({
        type: "replace",
        entries: changed,
        libraries: [...versions].map((v) => this.served(this.#stored(v))),
      });
    });
    this.#after(faults, "speech", () => {
      this.#speech.set(entry.id, this.#voice(entry));
      // A later commit is when lines that failed may get their voice.
      this.#voicePassing();
    });
    // Speech that never started leaves no line waiting.
    this.#unclaim(entry);
    return {
      ok: true,
      beat: entry.id,
      warnings: plan.warnings,
      ...(plan.notes.length === 0 ? {} : { notes: plan.notes }),
      ...(plan.reach === undefined ? {} : { reach: plan.reach }),
      ...(plan.taken.length === 0 ? {} : { carried: plan.taken }),
      replaced: {
        later: plan.later.map((l) => l.id),
        carried: plan.carried,
      },
      ...(await this.#answer(faults)),
    };
  }

  /**
   * Takes back the latest beat, as if it had never been committed, and
   * the next beat takes its id. Only the latest can go, since every
   * beat starts where the one before it ends. Library versions it made
   * stay, unused: versions are never renumbered, as viewers know them
   * by number.
   */
  remove(beat: string): Promise<RemoveResult> {
    const run = this.#queue.then(async (): Promise<RemoveResult> => {
      this.#landed = undefined;
      this.#before = this.#found();
      try {
        const result = await this.#remove(beat);
        if (result.ok) {
          this.#lastRejected = false;
        }
        return result;
      } catch (err) {
        if (this.#landed !== undefined) {
          // It was removed, and something after failed.
          this.#lastRejected = false;
          this.#fault("remove", err);
          return {
            ok: true,
            beat,
            snapshot: await this.snapshot(),
            faults: [AFTER_COMMIT.answer],
          };
        }
        const { warnings: _, ...failed } = this.#failed("remove", err, beat);
        return failed;
      } finally {
        this.#landed = undefined;
        this.#before = undefined;
      }
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  async #remove(beat: string): Promise<RemoveResult> {
    const beats = this.record.beats;
    const latest = beats.at(-1);
    if (latest === undefined) {
      return {
        ok: false,
        errors: [
          "nothing has been committed yet, so there is no beat to remove",
        ],
      };
    }
    if (latest.id !== beat) {
      return {
        ok: false,
        errors: [
          beats.some((b) => b.id === beat)
            ? notLatest(beat, beats)
            : `there is no beat "${beat}"; the latest is ${latest.id}, and only the latest can be removed`,
        ],
      };
    }
    const edits = this.record.edits?.length;
    beats.pop();
    (this.record.edits ??= []).push({
      beat,
      kind: "remove",
      at: new Date().toISOString(),
    });
    try {
      await this.host.store.save(this.record);
    } catch (err) {
      // Not stored, so not removed: the record goes back to what is.
      beats.push(latest);
      if (edits === undefined) {
        delete this.record.edits;
      } else {
        this.record.edits.length = edits;
      }
      throw new NotStored(err);
    }
    this.#landed = beat;
    this.#speech.delete(beat);
    const faults: string[] = [];
    this.#after(faults, "broadcast", () => {
      this.host.channel.broadcast({ type: "remove", beat });
      this.#tellVoice();
    });
    return { ok: true, beat, ...(await this.#answer(faults)) };
  }

  /**
   * Starts a reply that shows the scene in the conversation, for
   * `scene_show`: the beats committed from now on, new or replacing
   * others, are this reply's, until the next one starts. Returns the
   * reply's number and the index its first new beat will take.
   */
  showReply(): Promise<{ reply: number; first: number }> {
    const run = this.#queue.then(async () => {
      const replies = (this.record.replies ??= []);
      const first = this.record.beats.length;
      replies.push(first);
      await this.host.store.save(this.record);
      return { reply: replies.length - 1, first };
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }

  /**
   * The tag of a beat committed now: the latest reply's. A reply that
   * forgot to open its own view adds its beats to the one before, whose
   * view follows them.
   */
  #reply(): { reply?: number } {
    const n = this.record.replies?.length ?? 0;
    return n === 0 ? {} : { reply: n - 1 };
  }

  /** A stored library version, or the empty one for version 0. */
  #stored(version: number): LibraryVersion {
    return this.record.libraries[version - 1] ?? EMPTY_LIBRARY;
  }

  /**
   * Settles once every beat's narration under way has landed or failed,
   * and narrates nothing more: for what reads the story whole, as an
   * export, which carries what narration it has.
   */
  async speechDone(): Promise<void> {
    for (;;) {
      const pending = [...this.#speech.values()];
      await Promise.all(pending);
      if ([...this.#speech.values()].every((p) => pending.includes(p))) {
        return;
      }
    }
  }

  /** Settles once a beat's narration has been generated (or has failed). */
  speech(beat: string): Promise<void> {
    return this.#speech.get(beat) ?? Promise.resolve();
  }

  /**
   * Speaks every line of the story that has no audio yet, and settles
   * once all of them have landed or failed: for what needs the whole
   * story's voice and was asked for by the owner, as a video of it or a
   * page to publish. A line spoken before comes from the cache, and
   * with no speech service the lines stay silent.
   */
  narrate(): Promise<void> {
    return this.#narrateWhere(() => true, true);
  }

  /**
   * The owner asked, from their player, to narrate the story: voices
   * every line with no narration, spending their minutes with the same
   * admission and metering as a new beat's, whatever their "Narrate new
   * beats" says. Asked again while it is under way, it is the same
   * request, so each line is voiced once. What their minutes do not
   * cover is left with captions, its reason kept (`out`). Answers the
   * story's narration as it stands, the request's progress in it, and
   * when the request is over.
   */
  narrateStory(): {
    readonly voice: ViewerVoice;
    readonly done: Promise<void>;
  } {
    if (this.#request !== undefined) {
      return { voice: this.voice(), done: this.#request.done };
    }
    const on = new Set(this.speaking());
    const story = this.storyVoice();
    // Lines with no narration, and those narrated in another voice,
    // which keep their audio, and play it, until the new lands.
    const keys = new Set(
      this.record.beats.flatMap((b) =>
        b.lines.flatMap((l) => {
          const k = `${b.id}/${l.id}`;
          return (l.audio === undefined || !inVoice(l, story)) &&
            !on.has(k) &&
            !this.#inFlight.has(k)
            ? [k]
            : [];
        }),
      ),
    );
    if (keys.size === 0 || this.host.tts === null) {
      return { voice: this.voice(), done: Promise.resolve() };
    }
    const request = {
      keys,
      total: keys.size,
      done: Promise.resolve(),
    };
    this.#request = request;
    request.done = this.#narrateWhere((k) => keys.has(k), true, true)
      .catch((err: unknown) => this.#fault("narration", err))
      .finally(() => {
        if (this.#request === request) {
          this.#request = undefined;
        }
        this.#tellVoice();
      });
    this.#tellVoice();
    return { voice: this.voice(), done: request.done };
  }

  /**
   * Voices again lines whose speech failed, or waited on the hourly
   * limit (Unnarrated `failed`): the one kind VizMode voices on its own
   * after their beat's commit, as the hosted story's alarm does.
   */
  retry(): Promise<void> {
    return this.#narrateWhere((k, l) => this.#mayRetry(k, l), false);
  }

  /**
   * Whether a line is one VizMode voices again on its own: its speech
   * failed, or waited on the hourly limit, and not, as this session
   * knows, for a reason that trying again would not change.
   */
  #mayRetry(key: string, line: LineEntry): boolean {
    return (
      line.audio === undefined &&
      line.unnarrated === "failed" &&
      this.#unvoiced.get(key)?.passing !== false
    );
  }

  /**
   * Voices the lines owed a voice without the owner asking: those whose
   * speech failed, and those a change to how they are said took the
   * audio from (#owed). Never a line left with captions for want of
   * minutes, with narration off, in the sandbox or with no voice.
   */
  #narrateOwed(): Promise<void> {
    return this.#narrateWhere(
      (k, l) => this.#mayRetry(k, l) || this.#owed.has(l),
      false,
    );
  }

  /**
   * Speaks the lines without audio that `only` takes, beat by beat, as
   * their commit would have, and settles once all have landed or
   * failed. `asked` says the owner asked for it (SpeechMeter.admit).
   */
  async #narrateWhere(
    only: (key: string, line: LineEntry) => boolean,
    asked: boolean,
    otherVoice = false,
  ): Promise<void> {
    await Promise.all(
      this.record.beats.map(async (entry) => {
        // Speech already under way finishes first, and so does any that
        // another call starts meanwhile, so no line is asked for twice.
        let pending = this.#speech.get(entry.id);
        while (pending !== undefined) {
          await pending;
          const now = this.#speech.get(entry.id);
          pending = now === pending ? undefined : now;
        }
        const story = this.storyVoice();
        const wanted = (l: LineEntry) =>
          (l.audio === undefined || (otherVoice && !inVoice(l, story))) &&
          only(`${entry.id}/${l.id}`, l);
        if (this.host.tts === null || !entry.lines.some(wanted)) {
          return;
        }
        const speaking = this.#voice(entry, { only: wanted, asked });
        this.#speech.set(entry.id, speaking);
        await speaking;
      }),
    );
  }

  /**
   * The story's narration as its owner's player shows it (ViewerVoice):
   * its lines with none and none on its way, why, what voicing them
   * would send, a request to narrate it under way, and the owner's
   * minutes where the host meters them.
   */
  voice(): ViewerVoice {
    const on = new Set(this.speaking());
    const lexicon = this.record.pronounce ?? {};
    const said = this.#pronunciation();
    const story = this.storyVoice();
    let missing = 0;
    let otherVoice = 0;
    let characters = 0;
    const why: Partial<Record<Unnarrated | "unknown", number>> = {};
    const cost = (l: LineEntry) =>
      speechCharacters(spokenForm(writtenOf(l), lexicon, said).text);
    for (const b of this.record.beats) {
      for (const l of b.lines) {
        const k = `${b.id}/${l.id}`;
        if (on.has(k) || this.#inFlight.has(k)) {
          continue;
        }
        if (l.audio !== undefined) {
          // Narrated, but not in the story's voice: it plays, and is
          // narrated again only when the owner asks.
          if (!inVoice(l, story)) {
            otherVoice++;
            characters += cost(l);
          }
          continue;
        }
        missing++;
        const reason = l.unnarrated ?? "unknown";
        why[reason] = (why[reason] ?? 0) + 1;
        characters += cost(l);
      }
    }
    const minutes = this.host.meter?.minutes?.();
    const request = this.#request;
    return {
      speaks: this.host.tts !== null,
      missing,
      why,
      ...(otherVoice === 0 ? {} : { otherVoice }),
      characters,
      ...(request === undefined
        ? {}
        : {
            narrating: {
              done: request.total - request.keys.size,
              total: request.total,
            },
          }),
      ...(minutes === undefined ? {} : { minutes }),
    };
  }

  /**
   * The lines whose voice is on its way now, as `beat/line`: asked for
   * and not yet stored, failed or held back. A view waits for these to
   * play a beat voiced, and for no other line without audio, which
   * plays with captions at once. Empty where nothing is voiced.
   */
  speaking(): string[] {
    return [...this.#speaking.keys()].sort();
  }

  /**
   * Takes a beat's lines without audio to be on their way, as its
   * commit begins, unless no speech will be asked for: none with no
   * voice, whose lines are kept as made so (`sandbox` or `none`), and
   * none while the meter holds new lines back, which play with captions
   * from the start.
   */
  #claim(entry: BeatEntry): void {
    if (this.host.tts === null) {
      // No voice here: the lines keep why, stored with their beat, so
      // the owner's player can say it and nothing voices them unasked.
      const why: Unnarrated = this.host.sandbox === true ? "sandbox" : "none";
      for (const line of entry.lines) {
        if (line.audio === undefined) {
          line.unnarrated = why;
        }
      }
      return;
    }
    if (this.host.meter?.paused?.() === true) {
      return;
    }
    const keys = new Set(
      entry.lines
        .filter((l) => l.audio === undefined)
        .map((l) => `${entry.id}/${l.id}`),
    );
    if (keys.size > 0) {
      this.#claims.set(entry, keys);
      this.#speakingNow(keys, 1);
    }
  }

  /** Lets go of a beat's claim that no speech took (#claim). */
  #unclaim(entry: BeatEntry): void {
    const keys = this.#claims.get(entry);
    if (keys !== undefined) {
      this.#claims.delete(entry);
      this.#speakingNow(keys, -1);
    }
  }

  /** Counts lines in or out of those on their way, and tells views. */
  #speakingNow(keys: Iterable<string>, by: 1 | -1): void {
    for (const k of keys) {
      const n = (this.#speaking.get(k) ?? 0) + by;
      if (n > 0) {
        this.#speaking.set(k, n);
      } else {
        this.#speaking.delete(k);
      }
    }
    const lines = this.speaking();
    const said = JSON.stringify(lines);
    if (said === this.#speakingTold) {
      return;
    }
    this.#speakingTold = said;
    try {
      this.host.channel.broadcast({ type: "speaking", lines });
    } catch (err) {
      this.#fault("telling viewers which lines are being voiced", err);
    }
  }

  /**
   * An owner's view of the story opened: asks the host where their
   * minutes stand afresh, tells the views watching if that changed
   * anything, and answers the story's narration. Opening voices
   * nothing: lines with no narration are voiced only when the owner
   * asks (narrateStory).
   */
  async opened(): Promise<ViewerVoice> {
    try {
      await this.host.meter?.refresh?.();
    } catch (err) {
      this.#fault("reading the voice minutes", err);
    }
    this.#retryFailed();
    this.#tellVoice();
    return this.voice();
  }

  /**
   * Voices again, soon, lines whose speech failed (Unnarrated
   * `failed`), as when the story is opened or played: a session before
   * this one may have left them so, and its timer went with it. Their
   * beat was admitted when it was committed; no other line is voiced.
   */
  #retryFailed(): void {
    if (
      this.host.tts !== null &&
      this.record.beats.some((b) =>
        b.lines.some((l) => this.#mayRetry(`${b.id}/${l.id}`, l)),
      )
    ) {
      this.#narrateSoon();
    }
  }

  /**
   * Tells the views watching the story's narration, when it has
   * changed. A request through the sandbox endpoint, whose host has no
   * voice and no meter, tells nothing, and leaves what the views were
   * told as it was.
   */
  #tellVoice(): void {
    if (this.host.sandbox === true) {
      return;
    }
    const voice = this.voice();
    const said = JSON.stringify(voice);
    if (said === this.#voiceTold) {
      return;
    }
    this.#voiceTold = said;
    try {
      this.host.channel.broadcast({ type: "voice", voice });
    } catch (err) {
      this.#fault("telling viewers the story's narration", err);
    }
  }

  /** Voices again lines whose speech failed for a reason that may pass. */
  #voicePassing(): void {
    if (this.#failures().some((f) => f.passing)) {
      this.#narrateSoon();
    }
  }

  /**
   * Voices again, in the background, lines whose speech failed, at most
   * every REVOICE_MS; says whether it did.
   */
  #narrateSoon(): boolean {
    const now = Date.now();
    if (now - this.#revoicedAt < REVOICE_MS) {
      return false;
    }
    this.#revoicedAt = now;
    this.retry().catch((err: unknown) => this.#fault("narration", err));
    return true;
  }

  /**
   * The failures of lines that still have no voice, in the beats as
   * they stand; those of lines voiced, replaced or removed since are
   * forgotten.
   */
  #failures(): VoiceFailure[] {
    const out: VoiceFailure[] = [];
    for (const [k, f] of this.#unvoiced) {
      const beat = this.record.beats.find(
        (b) => b.id === f.beat && b.committed === f.committed,
      );
      const line = beat?.lines.find((l) => l.id === f.line);
      if (line === undefined || line.audio !== undefined) {
        this.#unvoiced.delete(k);
      } else {
        out.push(f);
      }
    }
    return out;
  }

  /**
   * The readout's lines on narration: lines whose speech has taken
   * longer than usual and is still being made (waiting its turn, or
   * being retried), and lines whose speech failed (voicing.ts). None
   * where the host voices nothing, or not for this request: no line
   * waits on a voice there.
   */
  #voiceLines(): string[] {
    if (this.host.tts === null) {
      return [];
    }
    const now = Date.now();
    const slow = [...this.#inFlight]
      .filter(([, since]) => now - since >= SLOW_SPEECH_MS)
      .map(([k]) => {
        const [beat = "", line = ""] = k.split("/");
        return { beat, line };
      });
    const failures = this.#failures();
    // While the meter holds voice back, the lines it left with captions
    // are named too: no failure. Those the hourly limit held are voiced
    // on their own once it allows; any other, as for want of minutes or
    // with narration off, only if the user asks.
    const told = new Set([
      ...this.#inFlight.keys(),
      ...failures.map((f) => `${f.beat}/${f.line}`),
    ]);
    const paused = this.host.meter?.paused?.() === true;
    const left = (kept: boolean) =>
      paused
        ? this.record.beats.flatMap((b) =>
            b.lines
              .filter(
                (l) =>
                  l.audio === undefined &&
                  !told.has(`${b.id}/${l.id}`) &&
                  (l.unnarrated === "failed") !== kept,
              )
              .map((l) => ({ beat: b.id, line: l.id })),
          )
        : [];
    return voiceLines(failures, slow, left(false), left(true));
  }

  /**
   * After a beat's speech: lines left silent by a failure that may pass
   * are voiced again later, by the host's wake (voiceLater) or, without
   * one, by a timer of the session's own while it stays in memory, at
   * longer and longer pauses for a day (voiceRetryDelay). Once none is
   * left, the next failure starts afresh.
   */
  #voiceLater(): void {
    if (!this.#failures().some((f) => f.passing)) {
      this.#failingSince = undefined;
      return;
    }
    if (this.host.voiceLater !== undefined) {
      try {
        this.host.voiceLater();
      } catch (err) {
        this.#fault("waking the session to voice lines again", err);
      }
      return;
    }
    const now = Date.now();
    this.#failingSince ??= now;
    if (this.#voiceTimer !== undefined) {
      return;
    }
    const ms = voiceRetryDelay(now - this.#failingSince);
    if (ms === undefined) {
      // A day of failing: from now on, only when the lines are needed.
      this.#failingSince = undefined;
      return;
    }
    const timer = setTimeout(() => {
      this.#voiceTimer = undefined;
      this.retry().catch((err: unknown) => this.#fault("narration", err));
    }, ms);
    // A process with nothing else to do may exit meanwhile.
    (timer as { unref?: () => void }).unref?.();
    this.#voiceTimer = timer;
  }

  /** Keeps speech made but not stored, the latest MADE_KEPT of it. */
  #keepMade(key: string, speech: Speech): void {
    this.#made.delete(key);
    this.#made.set(key, speech);
    for (const old of this.#made.keys()) {
      if (this.#made.size <= MADE_KEPT) {
        break;
      }
      this.#made.delete(old);
    }
  }

  /**
   * Generates speech for a beat's lines, in parallel, and tells viewers
   * as each lands. Lines that already have audio, kept by a replacement,
   * are left as they are. Each line is spoken with the lines around it
   * as context, which for a replaced beat includes the first line of the
   * beat after it.
   *
   * A line whose speech fails plays with captions, and the readout says
   * why (voicing.ts): one whose failure may pass is voiced again later
   * (#voiceLater), and when next needed. Its characters are told to the
   * meter only once its audio is stored, so a failed try costs the
   * person nothing, and speech made but not stored is kept to store
   * next time rather than asked for again.
   */
  async #speak(entry: BeatEntry, ask: SpeakAsk = {}): Promise<void> {
    const only = ask.only ?? (() => true);
    const tts = this.host.tts;
    if (tts === null) {
      return;
    }
    const index = this.record.beats.indexOf(entry);
    // The lines are spoken in the story's voice, as the catalog has it
    // now, and their audio is cached under that voice's name, so two
    // voices never share audio (voices.ts).
    const speaker = this.storyVoice();
    const cacheName = voiceCacheName(speaker);
    // The voice is given each line, and its neighbors for context, as
    // its markup and the story's lexicon say them, in the form its model
    // takes; the caption keeps the line as written. A line neither
    // changes keys its audio as before.
    const lexicon = this.record.pronounce ?? {};
    const voice = this.#pronunciation();
    const said = (line: LineEntry | undefined) =>
      line === undefined
        ? undefined
        : spokenForm(writtenOf(line), lexicon, voice).text;
    // Slower for a child. At the voice's own pace the request, and the
    // key its audio is kept under, are what they always were.
    const speed = audienceSettings(this.record.audience).speed;
    const paced = speed === 1 ? "" : `\u0000speed ${speed}`;
    const prior = said(this.record.beats[index - 1]?.lines.at(-1));
    const following = said(this.record.beats[index + 1]?.lines[0]);
    // A beat replaced or removed meanwhile is shown nowhere, and its
    // line ids may now name other lines, so its audio is not announced.
    const current = () => this.#current(entry);
    const failed = (line: LineEntry, step: VoiceStep, err: unknown) => {
      const at = { beat: entry.id, committed: entry.committed, line: line.id };
      this.#unvoiced.set(`${at.beat}/${at.line}`, voiceFailure(at, step, err));
      line.unnarrated = "failed";
    };
    // At its commit, the lines without audio; asked for (`only`), the
    // lines it names, which may be narrated in another voice already.
    const wanted = entry.lines.flatMap((line, i) =>
      (line.audio === undefined || ask.only !== undefined) && only(line)
        ? [{ line, i, spoken: spokenForm(writtenOf(line), lexicon, voice) }]
        : [],
    );
    // The lines on their way: claimed by the beat's commit (#claim), or,
    // for speech started later, as narrate's, now, before any wait. Views
    // are told again as each is stored, fails or is held back. Lines the
    // meter holds back already are not on their way: they play with
    // captions from the start, and their voice, should it come after
    // all, plays next time.
    const claimed = this.#claims.get(entry);
    this.#claims.delete(entry);
    const coming =
      claimed ??
      new Set(
        this.host.meter?.paused?.() === true && ask.asked !== true
          ? []
          : wanted.map(({ line }) => `${entry.id}/${line.id}`),
      );
    if (claimed === undefined) {
      this.#speakingNow(coming, 1);
    }
    const arrived = (k: string) => {
      if (coming.delete(k)) {
        this.#speakingNow([k], -1);
      }
    };
    // Where voice is metered, the readout answering this beat's commit
    // waits until its admission is in, so it can say why its lines are
    // silent (snapshot).
    const meter = this.host.meter;
    let admissionIn: (() => void) | undefined;
    if (meter !== undefined && wanted.length > 0) {
      const settled = new Promise<void>((resolve) => (admissionIn = resolve));
      this.#admitting.add(settled);
      void settled.then(() => this.#admitting.delete(settled));
    }
    let grant: SpeechGrant | undefined;
    let unchecked = false;
    try {
      // Each line's key, and its speech if it was made before.
      const found = await Promise.all(
        wanted.map(async ({ line, i, spoken }) => {
          const previous = i === 0 ? prior : said(entry.lines[i - 1]);
          const next = said(entry.lines[i + 1]) ?? following;
          const key = `audio/${await digest([cacheName, previous ?? "", spoken.text, next ?? ""].join("\u0000") + paced)}`;
          let cached: Alignment | null = null;
          let lookup: { readonly err: unknown } | undefined;
          // Speech made but not stored is stored again whole, whatever
          // of it a failed try left behind.
          if (this.#made.has(key)) {
            return { line, spoken, previous, next, key, cached, lookup };
          }
          try {
            const asset = await this.host.store.getAsset(`${key}.json`);
            cached =
              asset === null
                ? null
                : (JSON.parse(
                    new TextDecoder().decode(asset.bytes),
                  ) as Alignment);
          } catch (err) {
            lookup = { err };
          }
          return { line, spoken, previous, next, key, cached, lookup };
        }),
      );
      // Only speech to be made is asked for: lines whose speech was
      // made before cost nothing, and play whatever the meter says. A
      // line costs exactly the text the voice is sent, minus nothing:
      // ElevenLabs bills that text's characters, so the quotes, slashes
      // and IPA letters of a pronunciation count as the word would.
      const toMake = (f: (typeof found)[number]) =>
        f.cached === null && f.lookup === undefined;
      const asked = found.reduce(
        (n, f) => (toMake(f) ? n + speechCharacters(f.spoken.text) : n),
        0,
      );
      if (meter !== undefined && asked > 0) {
        try {
          grant = await meter.admit(
            asked,
            ask.asked === true ? { asked: true } : {},
          );
        } catch (err) {
          // Unchecked, nothing new is voiced; the lines play with
          // captions, and are voiced again once it can be checked.
          unchecked = true;
          grant = {
            characters: 0,
            voiced: () => undefined,
            done: () => undefined,
          };
          for (const f of found) {
            if (toMake(f)) {
              failed(f.line, "checking the voice allowance", err);
            }
          }
        }
      }
      admissionIn?.();
      // What is admitted is spent on the lines in their order, so a
      // beat past it is voiced up to a line and silent after, never
      // silent between two voiced lines.
      let left = grant?.characters ?? Number.POSITIVE_INFINITY;
      const admitted = new Set<number>();
      for (const [n, f] of found.entries()) {
        if (!toMake(f)) {
          continue;
        }
        const cost = speechCharacters(f.spoken.text);
        if (cost > left) {
          break;
        }
        left -= cost;
        admitted.add(n);
      }
      await Promise.all(
        found.map(async (f, n) => {
          const { line, spoken, previous, next, key } = f;
          const k = `${entry.id}/${line.id}`;
          let step: VoiceStep = "finding speech made before";
          try {
            if (f.lookup !== undefined) {
              throw f.lookup.err;
            }
            let alignment: Alignment;
            if (f.cached !== null) {
              alignment = f.cached;
            } else if (!admitted.has(n)) {
              // Past what the meter admitted, or not checked: captions,
              // and the readout's voice line says why. Past the grant,
              // the meter's own line does, not an earlier failure.
              if (!unchecked) {
                this.#unvoiced.delete(k);
                line.unnarrated = grant?.held ?? "out";
              }
              return;
            } else {
              this.#inFlight.set(k, Date.now());
              this.#tellVoice();
              let speech = this.#made.get(key);
              if (speech === undefined) {
                step = "making the speech";
                speech = await tts.speak(spoken.text, {
                  voice: speaker,
                  ...(previous === undefined ? {} : { previous }),
                  ...(next === undefined ? {} : { next }),
                  ...(speed === 1 ? {} : { speed }),
                });
                this.#keepMade(key, speech);
              }
              step = "storing the audio";
              await this.#store(key, speech);
              this.#made.delete(key);
              // Counted once, now that it is stored and can play.
              grant?.voiced(speechCharacters(spoken.text));
              alignment = speech.alignment;
            }
            // Nor is speech made before the lexicon changed how the line
            // is said; the change speaks it again.
            if (
              !current() ||
              spokenForm(
                writtenOf(line),
                this.record.pronounce ?? {},
                this.#pronunciation(),
              ).text !== spoken.text ||
              audienceSettings(this.record.audience).speed !== speed
            ) {
              return;
            }
            // The audio says which voice made it, the story's when it was
            // asked for: should the story's voice have changed meanwhile,
            // the line is narrated in another voice, and says so.
            line.audio = key;
            line.alignment = captionAlignment(line.text, spoken, alignment);
            delete line.unnarrated;
            this.#owed.delete(line);
            line.voice = speaker.key;
            line.model = speaker.model;
            this.#unvoiced.delete(k);
            this.#retimed.add(entry.id);
            this.host.channel.broadcast({
              type: "line",
              beat: entry.id,
              line: line.id,
              audio: key,
              alignment: line.alignment,
            });
          } catch (err) {
            // Without audio the viewer shows captions on estimated
            // timing, and the readout says why (voicing.ts).
            failed(line, step, err);
          } finally {
            this.#inFlight.delete(k);
            this.#request?.keys.delete(k);
            arrived(k);
            this.#tellVoice();
          }
        }),
      );
    } finally {
      // A failure before the admission still lets the readout go on,
      // and views wait for none of the lines it left.
      admissionIn?.();
      for (const k of [...coming]) {
        arrived(k);
      }
      grant?.done();
      this.#voiceLater();
      // The minutes as the admission left them, and the lines it held.
      this.#tellVoice();
    }
    if (current()) {
      await this.host.store.save(this.record);
    }
  }

  /**
   * Stores a line's speech: its audio, and its timing beside it as
   * `<key>.json`, the two at once. The timing is what a later lookup
   * finds speech made before by, so where it was stored and the audio
   * was not, it is overwritten with nothing, and the speech, kept in
   * memory (#made), is stored whole next time.
   */
  async #store(key: string, speech: Speech): Promise<void> {
    const timing = `${key}.json`;
    const [audio, timed] = await Promise.allSettled([
      this.host.store.putAsset(key, speech.audio, speech.type),
      this.host.store.putAsset(
        timing,
        new TextEncoder().encode(JSON.stringify(speech.alignment)),
        "application/json",
      ),
    ]);
    if (audio.status === "rejected") {
      if (timed.status === "fulfilled") {
        await this.host.store
          .putAsset(
            timing,
            new TextEncoder().encode("null"),
            "application/json",
          )
          .catch((err: unknown) =>
            this.#fault(
              `clearing the timing of ${key}, stored without its audio`,
              err,
            ),
          );
      }
      throw audio.reason;
    }
    if (timed.status === "rejected") {
      throw timed.reason;
    }
  }

  /**
   * The compact outline Claude reads: scene, params, library, warnings,
   * new events. It answers changes already stored, so it never fails:
   * each part is built on its own, and one that fails, a fault in
   * VizMode, reads as a line saying so while the rest still shows
   * (snapshot.ts's readoutPart). The host's `faults` makes a part fail
   * on purpose, for the tests.
   */
  snapshot(
    options: { markSeen?: boolean; full?: boolean } = {},
  ): Promise<string> {
    return this.#readout(options);
  }

  /**
   * The readout, or with `changes`, a change's: what it changed against
   * the story as it found it (#found), and the rest counted (#179).
   */
  async #readout(options: {
    markSeen?: boolean;
    full?: boolean;
    changes?: boolean;
  }): Promise<string> {
    try {
      return await this.#snapshot(options);
    } catch (err) {
      // Every part guards itself; this is for a fault around them.
      this.#fault("the readout", err);
      return `session: ${this.record.id}\nreadout: ${UNREADABLE}`;
    }
  }

  /**
   * The story's own lists as the readout gives them, entry by entry:
   * its pronunciations, its pictures, and its sources, with what the
   * sources line says of them all after them.
   */
  #lists(): StoryLists {
    const r = this.record;
    const images = Object.entries(r.images ?? {});
    // A picture an older story holds under its address goes unsaid
    // once it has a name, which a beat giving the address is given.
    const pictures = images.filter(
      ([name, e]) =>
        !isImageUrl(name) ||
        !images.some(([other, o]) => !isImageUrl(other) && o.from === e.from),
    );
    return {
      pronounced: new Map(
        Object.entries(r.pronounce ?? {}).map(([word, as]) => [
          word,
          `${word} as "${as}"`,
        ]),
      ),
      pictures: new Map(
        pictures.map(([name, e]) => [name, `${name} (${e.width}×${e.height})`]),
      ),
      data: new Map(
        dataOf(this.#sourcesFor(undefined)).map(({ name, key }) => [
          name,
          this.#dataLabel(name, key),
        ]),
      ),
      sources: new Map(
        Object.entries(r.sources ?? {}).map(([id, e]) => [
          id,
          `${id} = ${sourceLabel(e)}, "${e.title}"${e.url === undefined ? "" : ` <${e.url}>`}`,
        ]),
      ),
      sourcesTail: [
        ...(r.confidence === undefined
          ? []
          : [`a citation that says nothing is ${r.confidence}`]),
        ...(r.sourcesCard === true
          ? ["the story closes on a card of them"]
          : []),
      ].join(" · "),
    };
  }

  /**
   * The story as a change finds it, for its readout to list what the
   * change did (#179): its beats, which fold to its end, and its lists.
   * A list that cannot be read leaves them empty, and the readout
   * whole.
   */
  #found(): Before {
    let lists: StoryLists | undefined;
    try {
      lists = this.#lists();
    } catch {
      lists = undefined;
    }
    return {
      beats: lists === undefined ? [] : [...this.record.beats],
      lists: lists ?? {
        pronounced: new Map(),
        pictures: new Map(),
        data: new Map(),
        sources: new Map(),
        sourcesTail: "",
      },
    };
  }

  async #snapshot(options: {
    markSeen?: boolean;
    full?: boolean;
    changes?: boolean;
  }): Promise<string> {
    // What reads the same on every readout is said in full only on the
    // first a conversation gets of the story (#157).
    const full = options.full === true;
    // A change's readout lists what changed against the story as the
    // change found it, when it had a beat and has one still (#179).
    const before =
      options.changes === true &&
      !full &&
      this.#before !== undefined &&
      this.#before.beats.length > 0 &&
      this.record.beats.length > 0
        ? this.#before
        : undefined;
    const faults = this.host.faults;
    const line = (name: string, build: () => string): string =>
      readoutPart(name, faults, () => {
        const text = build();
        return text === "" ? [] : [text.replace(/\n$/, "")];
      }).map((l) => `${l}\n`)[0] ?? "";
    /**
     * A part that awaits, made to fail on purpose as `name`; one that
     * fails reads as the line saying `shown` could not be read out.
     */
    const awaited = async <T>(
      name: string,
      shown: string,
      work: () => Promise<T>,
    ): Promise<{ value: T } | { line: string }> => {
      try {
        if (faults?.includes(name) === true) {
          throw new Error(`a fault made on purpose in ${name}`);
        }
        return { value: await work() };
      } catch (err) {
        this.#fault(`the readout's ${name}`, err);
        return { line: `${shown}: ${UNREADABLE}` };
      }
    };
    // A beat committed just now is being admitted for speech; its
    // answer says whether the readout has a voice line.
    const admitting = [...this.#admitting];
    const scene = await awaited("fold", "scene", () =>
      this.#folding(() => this.scene()),
    );
    await Promise.allSettled(admitting);
    const events = await awaited("events", "viewer events", async () => {
      const log = await this.host.store.readEvents();
      const fresh = log.slice(this.record.eventsSeen);
      if (options.markSeen !== false && fresh.length > 0) {
        this.record.eventsSeen = log.length;
        await this.host.store.save(this.record);
      }
      return fresh;
    });
    // The story's end as the change found it, and what of the story's
    // own lists changed since; a fold that fails leaves it all whole.
    const against = await (async () => {
      if (before === undefined) {
        return undefined;
      }
      try {
        const library = before.beats.at(-1)!.library;
        const scene = await this.#folding(() =>
          sceneOf(before.beats, (v) => this.library(v)),
        );
        return { scene, library: this.#stored(library) };
      } catch (err) {
        this.#fault("the readout's changes", err);
        return undefined;
      }
    })();
    // The story's own lists, whole and as what changed, and what giving
    // only what changed saves, for the readout to give the shorter.
    const lists = (() => {
      if (against === undefined) {
        return undefined;
      }
      try {
        const now = this.#lists();
        const whole = listLines(now);
        const changed = listLines(now, before!.lists);
        const length = (l: ListLines) =>
          [...l.pronounced, ...l.pictures, ...l.data, ...l.sources].join("\n")
            .length;
        return { changed, saved: length(whole) - length(changed) };
      } catch (err) {
        this.#fault("the readout's changes", err);
        return undefined;
      }
    })();
    // Where each node is drawn takes evaluating the scene: the engine's.
    const body =
      "line" in scene
        ? scene
        : await awaited("engine", "scene", () =>
            this.#engine.readout(
              {
                scene: scene.value,
                library: this.#stored(this.libraryVersion),
                beat: this.record.beats.at(-1)?.id ?? null,
                beats: this.record.beats.length,
                events: "value" in events ? events.value : [],
                edits: this.record.edits ?? [],
                images: this.images(),
                ...(full ? { full: true } : {}),
                ...(against === undefined
                  ? {}
                  : {
                      against,
                      unchanged: lists?.changed.unchanged ?? [],
                      saved: lists?.saved ?? 0,
                    }),
                ...(faults === undefined ? {} : { faults }),
              },
              this.#jobLibraries(),
            ),
          );
    // The story's own lists give what changed only where the scene's
    // parts did: a readout the engine gave whole, because the scene
    // could not be compared or what changed was no shorter, is whole.
    const listed =
      lists !== undefined &&
      "value" in body &&
      /^unchanged: .*; scene_get shows the whole$/m.test(body.value)
        ? lists.changed
        : undefined;
    // Named first, so a conversation resumed against a restarted server
    // can find its session again in its own history.
    // What the person named stays theirs, so the model is asked only
    // for the rest.
    const story = line("story", () => {
      const r = this.record;
      const theirs = r.named ?? [];
      if (r.title === undefined) {
        const asked = ["title", "description", "category", "poster"]
          .filter((f) => !theirs.includes(f as StoryNameField))
          .map((f) => `"${f}"`);
        return `story: untitled; name it with "story": {${asked.join(", ")}} on a beat`;
      }
      const kept =
        theirs.length === 0
          ? ""
          : ` (the user's ${theirs.join(" and ")}, which ${theirs.length === 1 ? "stays" : "stay"})`;
      // The model's own description it wrote, so a later readout leaves
      // it out; one the person wrote it has seen only here.
      const described =
        r.description !== undefined && (full || theirs.includes("description"));
      return `story: "${r.title}"${described ? ` · ${r.description}` : ""}${kept}`;
    });
    // The series it is in, kept by the host apart from the story, as
    // it stands now; a story in none has no line, and no nudge.
    const placed = await awaited("series", "series", async () => {
      const place = await this.host.series?.of(this.record.id);
      return place === undefined || place === null
        ? ""
        : `${seriesLine(place)}\n`;
    });
    const series = "line" in placed ? `${placed.line}\n` : placed.value;
    const poster =
      this.record.title === undefined
        ? ""
        : line("poster", () => posterLine(this.poster(), full));
    // Why new lines are silent, where voice is metered and paused,
    // and which lines are still being voiced, or never will be.
    const voice = line("voice", () => {
      const paused = this.host.meter?.note();
      const retimed = this.record.beats
        .map((b) => b.id)
        .filter((id) => this.#retimed.has(id));
      this.#retimed.clear();
      return [
        ...(paused === undefined ? [] : [`voice: ${paused}`]),
        ...this.#voiceLines(),
        ...(retimed.length === 0
          ? []
          : [
              `timing: ${retimed.join(", ")} ${retimed.length === 1 ? "has" : "have"} narration audio now, so ${retimed.length === 1 ? "its" : "their"} words are timed by it, not the estimate; ${ESTIMATE_ERROR}, so a picture or film taken before can show a change early`,
            ]),
      ].join("\n");
    });
    const forked = line("forked from", () => {
      const origin = this.record.forkedFrom;
      return origin === undefined
        ? ""
        : `forked from: ${originLabel(origin)}, a copy that is this story's own; the original does not change`;
    });
    const shelf = line("category", () => {
      const category = this.record.category;
      return category === undefined
        ? `category: none; set "story": {"category"} to the one that fits${full ? `: ${CATEGORY_IDS.join(", ")}` : `, one of those scene_beat's "story" lists`}`
        : `category: ${category.id}${category.by === "person" ? " (the user's choice, which stays)" : ""}`;
    });
    const told = line("audience", () =>
      this.record.audience === undefined
        ? ""
        : `audience: ${this.record.audience} · ${audienceAdvice(this.record.audience)}`,
    );
    // The story's own lists: whole, or what changed in each (#179).
    const own = (): ListLines => listed ?? listLines(this.#lists());
    const said = line("pronounced", () => own().pronounced.join("\n"));
    const held = line("pictures", () => own().pictures.join("\n"));
    const data = line("data", () => own().data.join("\n"));
    const sources = line("sources", () => own().sources.join("\n"));
    const unread = "line" in events ? `\n${events.line}` : "";
    const versions = line("versions", () => this.componentVersions());
    const drafts = line("drafts", () => this.draftsLine());
    return `session: ${this.record.id}\n${story}${series}${poster}${voice}${forked}${shelf}${told}${said}${held}${data}${sources}${versions}${drafts}${"line" in body ? body.line : body.value}${unread}`;
  }

  /** The scene evaluated, where the engine runs in this process. */
  evaluate(
    scene: Scene,
    params?: Readonly<Record<string, number | boolean>>,
  ): Frame {
    if (this.#engine.evaluate === undefined) {
      throw new Error("this host evaluates scenes elsewhere, not here");
    }
    return this.#engine.evaluate(scene, this.library(), {
      ...(params === undefined ? {} : { params }),
      images: this.images(),
    });
  }

  /**
   * Renders a moment as PNG: the end of a beat, the state after one of
   * its steps, or the picture as a word of its narration begins.
   * Defaults to the end of the latest beat. The label says which moment
   * it drew, in words a miscounted step or a misplaced word shows up in.
   */
  async frame(options: FrameOptions = {}): Promise<Still> {
    const listed = partNames(options.parts);
    if ("errors" in listed) {
      throw new Error(listed.errors.join("\n"));
    }
    const list = "names" in listed ? { parts: listed.names } : {};
    if (options.sweep === undefined) {
      const { tile, label } = await this.#still(options);
      const drawing = await this.#draw([tile], {
        width: options.width ?? 1280,
        ...list,
        ...(options.light === true ? { light: true } : {}),
        ...(options.region === undefined ? {} : { region: options.region }),
      });
      return {
        png: await this.#png(
          drawing.svg,
          `the picture of ${label}`,
          options.region,
        ),
        label,
        ...(drawing.parts === undefined ? {} : { parts: drawing.parts }),
      };
    }
    // The same sheet a draft's sweep draws, of a committed beat: the
    // moment asked for, once for each combination of values.
    const index = this.#beatIndex(options.beat);
    const entry = this.record.beats[index]!;
    const { folded: swept } = await this.#committed(index);
    const tiles = sweepTiles(options.sweep, beatParams(swept));
    if (tiles.errors.length > 0) {
      throw new Error(tiles.errors.join("\n"));
    }
    const sheet: DrawTile[] = [];
    let moment = "";
    for (const tile of tiles.tiles) {
      const { sweep: _, ...one } = options;
      const still = await this.#still({
        ...one,
        beat: entry.id,
        params: { ...options.params, ...tile.params },
      });
      moment ||= still.label.replace(/, with .*$/, "");
      sheet.push({ ...still.tile, label: tile.label });
    }
    const drawing = await this.#draw(sheet, {
      width: options.width ?? 1600,
      columns: options.columns ?? sheetColumns(sheet.length),
      ...list,
      ...(options.region === undefined ? {} : { region: options.region }),
    });
    return {
      png: await this.#png(
        drawing.svg,
        `the sheet of ${moment}`,
        options.region,
      ),
      label: `${moment}${withParams(options.params)}, at each of ${tiles.tiles.map((t) => t.label).join("; ")}`,
      ...(drawing.parts === undefined
        ? {}
        : { parts: `at ${tiles.tiles[0]!.label}:\n${drawing.parts}` }),
    };
  }

  /**
   * The still a frame shows, as a tile to draw, and the words that say
   * which moment it is.
   */
  async #still(
    options: FrameOptions,
  ): Promise<{ tile: DrawTile; label: string }> {
    const overridden = withParams(options.params);
    if (options.at !== undefined) {
      if (options.step !== undefined) {
        throw new Error(
          `"step" and "at" both choose the moment to draw; give one of them`,
        );
      }
      const index = this.#beatIndex(options.beat);
      const entry = this.record.beats[index]!;
      // Real narration timing moves words; wait for it, so the picture
      // is the one the user sees at that word.
      await this.speech(entry.id);
      const { folded, timeline } = await this.#committed(index);
      const defs = beatParams(folded);
      const params = checkParams(options.params, defs, entry.id);
      const readings = clockReadings(params, defs);
      const t = momentOf(options.at, folded, timeline, index, "at");
      const schedule = timeline.schedule(index);
      const estimated = schedule.lines.every((l) => l.spoken)
        ? ""
        : ", timed by an estimate until its narration has audio";
      return {
        tile: { chapter: index, t, mode: "alone", params, readings },
        label: `${entry.id} at "${options.at}" (${t.toFixed(2)} s of ${schedule.duration.toFixed(2)} s${estimated})${overridden}`,
      };
    }
    // An empty session draws its empty scene, as the viewer shows it.
    const index =
      options.beat === undefined && this.record.beats.length === 0
        ? -1
        : this.#beatIndex(options.beat);
    let state: Scene = EMPTY_SCENE;
    let label = "the empty scene: nothing is committed yet";
    let timeline: Timeline | undefined;
    if (index >= 0) {
      const id = this.record.beats[index]!.id;
      const committed = await this.#committed(index);
      const folded = committed.folded;
      timeline = committed.timeline;
      const count = folded.states.length;
      state = folded.end;
      label = `${id} at its end, after all ${count} steps`;
      if (options.step !== undefined) {
        const s = folded.states[options.step - 1];
        if (s === undefined) {
          throw new Error(`beat ${id} has steps 1 to ${count}`);
        }
        state = s;
        label = `${id} after ${stepLabel(folded, options.step - 1)}`;
      }
    }
    label += overridden;
    const params = checkParams(
      options.params,
      state.params,
      index >= 0 ? this.record.beats[index]!.id : "the empty scene",
    );
    const library = index >= 0 ? this.record.beats[index]!.library : 0;
    // Clocks and relaxing params read as at the moment the still shows:
    // the step done, or the beat's end, unless the params give one a
    // value of its own.
    let clocks: Record<string, number> = {};
    if (timeline !== undefined) {
      clocks = timeline.timed(
        index,
        options.step === undefined
          ? timeline.schedule(index).duration
          : timeline.stepTime(index, options.step - 1),
      );
    }
    return {
      tile: { state, library, params: { ...clocks, ...params } },
      label,
    };
  }

  /**
   * Films a beat: a contact sheet of its frames over time, each labeled
   * with its moment and the word being spoken, to check motion that a
   * picture of one state cannot show.
   *
   * Frames are spread evenly in time rather than placed where changes
   * start. A change has not visibly begun at its start, so a frame there
   * shows nothing new, while even spacing samples a long animation
   * several times along its way. To look closely at one short change,
   * `from` and `to` narrow the film to the words around it.
   */
  async film(options: FilmOptions = {}): Promise<Film> {
    const index = this.#beatIndex(options.beat);
    const entry = this.record.beats[index]!;
    await this.speech(entry.id);
    const { folded, timeline } = await this.#committed(index);
    const defs = beatParams(folded);
    const params = checkParams(options.params, defs, entry.id);
    const readings = clockReadings(params, defs);
    const mode = options.mode ?? "alone";
    const duration = timeline.duration(index, mode);
    // In sequence a scene cut plays before the beat's own timeline.
    const lead = mode === "sequence" ? timeline.cut(index) : 0;
    const when = (at: string, role: string): number =>
      at === "start"
        ? 0
        : at === "end"
          ? duration
          : lead + momentOf(at, folded, timeline, index, role);
    // A beat that opens on an empty frame starts its film where the
    // first thing shows, not on a blank frame before its entrance.
    const opens =
      options.from === undefined && mode === "alone"
        ? firstShowing(folded, timeline.schedule(index))
        : undefined;
    const from =
      options.from === undefined ? (opens ?? 0) : when(options.from, "from");
    const to = options.to === undefined ? duration : when(options.to, "to");
    if (to <= from) {
      throw new Error(
        `"from" must come before "to": "${options.from ?? "start"}" begins at ${from.toFixed(2)} s and "${options.to ?? "end"}" at ${to.toFixed(2)} s`,
      );
    }
    const times: number[] = [];
    if (options.fps !== undefined) {
      for (let t = from; t <= to + 1e-9; t += 1 / options.fps) {
        times.push(t);
      }
    } else {
      const n = Math.max(2, Math.round(options.frames ?? FILM_FRAMES));
      for (let i = 0; i < n; i++) {
        times.push(from + ((to - from) * i) / (n - 1));
      }
    }
    const drawing = await this.#draw(
      times.map((t) => ({ chapter: index, t, mode, params, readings })),
      {
        width: options.width ?? 1600,
        columns: options.columns ?? sheetColumns(times.length),
        ...(options.light === true ? { light: true } : {}),
      },
    );
    return {
      png: await this.#png(drawing.svg, `the film of ${entry.id}`),
      beat: entry.id,
      mode,
      duration,
      times,
      spoken: timeline.schedule(index).lines.every((l) => l.spoken),
      ...(opens === undefined ? {} : { opens }),
    };
  }

  /** The index of a committed beat, the latest by default. */
  #beatIndex(beat: string | undefined): number {
    const count = this.record.beats.length;
    if (count === 0) {
      throw new Error(
        "nothing has been committed yet, so there is no beat to draw",
      );
    }
    if (beat === undefined) {
      return count - 1;
    }
    const index = this.record.beats.findIndex((b) => b.id === beat);
    if (index < 0) {
      throw new Error(`there is no beat "${beat}"; beats are b1 to b${count}`);
    }
    return index;
  }

  /** A committed beat, folded over the scene the beats before it leave. */
  #fold(index: number): Folded {
    const entry = this.record.beats[index]!;
    return foldBeat(
      this.#sceneBefore(index),
      entry.beat,
      this.library(entry.library),
    );
  }

  /** The scene the first `count` committed beats leave. */
  #sceneBefore(count: number): Scene {
    if (count === this.#ahead?.count) {
      return this.#ahead.scene;
    }
    let scene = EMPTY_SCENE;
    for (const entry of this.record.beats.slice(0, count)) {
      scene = foldBeat(scene, entry.beat, this.library(entry.library)).end;
    }
    return scene;
  }

  /**
   * A committed beat folded, and the timeline of every committed beat,
   * with the narration timing known so far, to place its moments in.
   */
  async #committed(
    index: number,
  ): Promise<{ folded: Folded; timeline: Timeline }> {
    return this.#folding(() => ({
      folded: this.#fold(index),
      timeline: this.#timeline(),
    }));
  }

  /**
   * The first `count` committed beats, every one by default, placed in
   * time with the narration timing known so far. It draws nothing, so
   * it needs no engine.
   */
  #timeline(count: number = this.record.beats.length): Timeline {
    const timeline = new Timeline();
    for (const c of this.#chapters(count)) {
      timeline.push({
        id: c.id,
        beat: c.beat,
        library: this.library(c.library),
        ...(c.audience === undefined ? {} : { audience: c.audience }),
      });
      for (const line of c.lines) {
        if (line.alignment !== undefined) {
          timeline.setTiming(
            c.id,
            line.id,
            timingFromAlignment(line.text, line.alignment),
          );
        }
      }
    }
    return timeline;
  }

  /**
   * A player loaded with the first `count` committed beats, every one by
   * default, and the narration timing known so far, where the engine
   * runs in this process, for what is drawn here frame by frame.
   */
  player(count: number = this.record.beats.length): Player {
    if (this.#engine.player === undefined) {
      throw new Error("this host draws elsewhere, so it has no player here");
    }
    return this.#engine.player(
      this.#chapters(count),
      (version) => this.library(version),
      this.images(),
    );
  }

  /**
   * The story's video drawn by an engine in another process, where the
   * engine draws one (host-local's), or null where the player is here.
   */
  async video(options: VideoOptions): Promise<StoryVideo | null> {
    if (this.#engine.video === undefined) {
      return null;
    }
    const hrefs = await this.imageHrefs();
    const keys = Object.values(this.record.images ?? {}).map((e) => e.key);
    return this.#engine.video(
      {
        chapters: this.#chapters(this.record.beats.length),
        beats: this.record.beats,
        images: this.images(),
        hrefs: Object.fromEntries(
          keys.flatMap((k) => {
            const href = hrefs(k);
            return href === undefined ? [] : [[k, href] as const];
          }),
        ),
        ...(this.record.title === undefined
          ? {}
          : { title: this.record.title }),
        ...(this.record.description === undefined
          ? {}
          : { description: this.record.description }),
        options,
      },
      this.#jobLibraries(),
    );
  }

  /** Records something a viewer did. */
  async receive(event: ViewerEvent): Promise<void> {
    if (event.kind === "prefs") {
      await savePrefs(this.host, event);
      return;
    }
    await this.host.store.appendEvent(event);
    if (event.kind === "play" || event.kind === "replay") {
      this.#retryFailed();
    }
  }

  /** Starts over: an empty scene and library. Viewers clear. */
  reset(): Promise<ResetResult> {
    const run = this.#queue.then(async (): Promise<ResetResult> => {
      const r = this.record;
      const was = {
        beats: r.beats,
        libraries: r.libraries,
        eventsSeen: r.eventsSeen,
        edits: r.edits,
        forkedFrom: r.forkedFrom,
      };
      r.beats = [];
      r.libraries = [];
      r.eventsSeen = 0;
      r.edits = [];
      // Nothing of a story it was forked from is left to credit.
      delete r.forkedFrom;
      try {
        await this.host.store.save(r);
      } catch (err) {
        // Not stored, so not reset: the record goes back to what is.
        Object.assign(r, was);
        if (was.forkedFrom === undefined) {
          delete r.forkedFrom;
        }
        throw new NotStored(err);
      }
      this.#lastRejected = false;
      const before = JSON.stringify(this.#carried);
      this.#carried = {};
      this.#unkept.clear();
      await this.#storeCarried(before);
      this.#drafts = [];
      await this.#storeDrafts();
      this.#libraries.clear();
      const faults: string[] = [];
      try {
        if (this.#engine.libraryNow === undefined) {
          await this.#load(0);
        }
      } catch (err) {
        this.#fault("reloading the standard components", err);
      }
      try {
        if (this.host.faults?.includes("clear events") === true) {
          throw new Error("a fault made on purpose in clear events");
        }
        await this.host.store.clearEvents();
      } catch (err) {
        this.#fault("clear events", err);
        faults.push(AFTER_COMMIT["clear events"]);
      }
      this.#after(faults, "broadcast", () => {
        this.host.channel.broadcast({ type: "reset" });
        this.#tellVoice();
      });
      return { faults };
    });
    this.#queue = run.catch(() => undefined);
    return run;
  }
}

/**
 * Seconds into a beat at which a word of its narration begins, by the
 * narration audio's timing where it has arrived and the estimate where
 * not. `start` and `end` are the beat's own.
 */
function momentOf(
  at: string,
  folded: Folded,
  timeline: Timeline,
  index: number,
  role: string,
): number {
  const schedule = timeline.schedule(index);
  if (at === "start") {
    return 0;
  }
  if (at === "end") {
    return schedule.duration;
  }
  if (folded.lines.length === 0) {
    throw new Error(
      `${role}: this beat says nothing, so it has no word "${at}"; use "start" or "end"`,
    );
  }
  let found: { line: { id: string }; word: number };
  try {
    found = findBeatWord(at, folded.lines);
  } catch (err) {
    if (err instanceof BeatError) {
      throw new Error(`${role}: ${err.message}`, { cause: err });
    }
    throw err;
  }
  const line = schedule.lines.find((l) => l.id === found.line.id)!;
  return line.words[found.word]!;
}

/**
 * A step as a still names it: `step 5 of 9 (camera)`. A say is quoted,
 * a long one by its first words, since says count as steps and are the
 * steps a count leaves out.
 */
function stepLabel(folded: Folded, index: number): string {
  const step = folded.script[index]!;
  const of = `step ${index + 1} of ${folded.states.length}`;
  if (isSay(step)) {
    const caption = captionOf(step.say);
    const words = caption.split(/\s+/);
    const quote =
      words.length > 8 ? `${words.slice(0, 6).join(" ")}…` : caption;
    return `${of} (say "${quote}")`;
  }
  return describeStep(step, index).replace(/^step \d+/, of);
}

/** The overrides a picture was drawn with, as its label ends. */
function withParams(params: ParamValues | undefined): string {
  const set = Object.entries(params ?? {});
  return set.length === 0
    ? ""
    : `, with ${set.map(([k, v]) => `${k} = ${String(v)}`).join(", ")}`;
}

/**
 * Every param a beat declares at any point, so an override may name one
 * the beat adds or removes partway.
 */
function beatParams(folded: Folded): Readonly<Record<string, ParamDef>> {
  const out: Record<string, ParamDef> = { ...folded.start.params };
  for (const state of [...folded.states, folded.end]) {
    Object.assign(out, state.params);
  }
  return out;
}

/**
 * Checks param overrides against the params they would replace: each
 * must exist, have the param's type, and lie within its range, as a
 * user's control would keep it. Every problem is named at once.
 */
function checkParams(
  given: ParamValues | undefined,
  defs: Readonly<Record<string, ParamDef>>,
  where: string,
): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = {};
  if (given === undefined) {
    return out;
  }
  const names = Object.keys(defs);
  const errors: string[] = [];
  for (const [name, value] of Object.entries(given)) {
    // A clock takes a number like any param, and the reading given is
    // the one drawn, as a draft's sweep takes it.
    const def = defs[name];
    if (def === undefined) {
      errors.push(
        names.length === 0
          ? `params: ${where} has no params, so "${name}" cannot be set`
          : `params: ${where} has no param "${name}"${suggest(name, names)}; its params: ${names.join(", ")}`,
      );
    } else if (isDerived(def)) {
      errors.push(`params: ${derivedRefusal(name, def, "a frame")}`);
    } else if (
      typeof value !== typeof def.value ||
      (typeof value === "number" && !Number.isFinite(value))
    ) {
      const kind = typeof def.value === "boolean" ? "a true/false" : "a number";
      errors.push(
        `params: "${name}" is ${kind} param, so ${typeof value === "number" ? String(value) : (JSON.stringify(value) ?? String(value))} cannot set it`,
      );
    } else if (
      typeof value === "number" &&
      ((def.min !== undefined && value < def.min) ||
        (def.max !== undefined && value > def.max))
    ) {
      errors.push(
        `params: "${name}" ranges from ${def.min ?? "-∞"} to ${def.max ?? "∞"}, so ${value} is out of its range`,
      );
    } else {
      out[name] = value as number | boolean;
    }
  }
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  return out;
}

/**
 * The overrides that give clocks a reading, which a player takes apart
 * from the rest: the user's controls never set a clock, a still may.
 */
function clockReadings(
  params: Readonly<Record<string, number | boolean>>,
  defs: Readonly<Record<string, ParamDef>>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, value] of Object.entries(params)) {
    if (isClock(defs[name]) && typeof value === "number") {
      out[name] = value;
    }
  }
  return out;
}

/**
 * Warnings for the Callouts labels that stand on different sides in
 * pictures of a sweep that differ only in their clocks' readings: as
 * the scene plays, such a label would jump from side to side. Callouts
 * hold an "auto" side while clocks run, so this names one they could
 * not hold.
 */
export function sidesThatJump(
  tiles: readonly {
    readonly label: string;
    readonly params: Readonly<Record<string, number | boolean>>;
  }[],
  sides: readonly Readonly<Record<string, string>>[] | undefined,
  defs: Readonly<Record<string, ParamDef>>,
): string[] {
  if (sides === undefined) {
    return [];
  }
  // The pictures that differ only in their clocks, together.
  const groups = new Map<string, number[]>();
  tiles.forEach((t, i) => {
    const others = Object.entries(t.params).filter(
      ([name]) => !isClock(defs[name]),
    );
    if (others.length === Object.keys(t.params).length) {
      return;
    }
    const key = JSON.stringify(others);
    groups.set(key, [...(groups.get(key) ?? []), i]);
  });
  const out: string[] = [];
  for (const group of groups.values()) {
    const names = new Set(group.flatMap((i) => Object.keys(sides[i] ?? {})));
    for (const name of names) {
      // Each side it takes, at the first picture where it does.
      const at = new Map<string, string>();
      for (const i of group) {
        const side = sides[i]?.[name];
        if (side !== undefined && !at.has(side)) {
          at.set(side, tiles[i]!.label);
        }
      }
      if (at.size < 2) {
        continue;
      }
      const { node, part } = splitPart(name);
      const where = [...at]
        .map(
          ([side, label]) =>
            `${side === "above" || side === "below" ? side : `on the ${side}`} at ${label}`,
        )
        .join(", ");
      out.push(
        `node "${node}": its label "${part ?? node}" stands ${where}, so as the clock runs it would jump from side to side; give it a "side"`,
      );
    }
  }
  return out;
}

/** The most pictures one sweep may ask for, as many as a film's frames. */
export const SWEEP_LIMIT = 24;

/**
 * The pictures a sweep asks for: every combination of the values it
 * gives each param, the last param varying fastest, each labeled with
 * its values. Each param must be one the beat has, and each value one
 * the param takes, as for a frame's params. A clock may be swept too:
 * its value replaces what it reads at the beat's end. The tiles are
 * those of the params given well, and the errors say what was not:
 * a frame refuses on any, a draft draws what it can and warns.
 */
function sweepTiles(
  sweep: unknown,
  defs: Readonly<Record<string, ParamDef>>,
): {
  tiles: {
    label: string;
    params: Readonly<Record<string, number | boolean>>;
  }[];
  errors: string[];
} {
  const usage = `sweep: {"param": [value, …]}, such as {"st": [3.5, 3.56, 3.8]}: the beat's end is drawn at each value`;
  if (
    typeof sweep !== "object" ||
    sweep === null ||
    Array.isArray(sweep) ||
    Object.keys(sweep).length === 0
  ) {
    return { tiles: [], errors: [usage] };
  }
  const names = Object.keys(defs);
  const errors: string[] = [];
  const axes: { name: string; values: (number | boolean)[] }[] = [];
  for (const [name, values] of Object.entries(sweep)) {
    const def = defs[name];
    if (def === undefined) {
      errors.push(
        names.length === 0
          ? `sweep: the beat has no params, so "${name}" cannot be swept`
          : `sweep: the beat has no param "${name}"${suggest(name, names)}; its params: ${names.join(", ")}`,
      );
      continue;
    }
    if (isDerived(def)) {
      errors.push(`sweep.${name}: ${derivedRefusal(name, def, "a sweep")}`);
      continue;
    }
    if (!Array.isArray(values) || values.length === 0) {
      errors.push(`sweep.${name}: a list of values, such as [1, 1.5, 2]`);
      continue;
    }
    const kind = typeof def.value;
    const bad = values.filter(
      (x) =>
        typeof x !== kind ||
        (typeof x === "number" &&
          (!Number.isFinite(x) ||
            (def.min !== undefined && x < def.min) ||
            (def.max !== undefined && x > def.max))),
    );
    if (bad.length > 0) {
      errors.push(
        kind === "boolean"
          ? `sweep.${name}: "${name}" is a true/false param, so give true and false, not ${bad.map((x) => JSON.stringify(x)).join(", ")}`
          : `sweep.${name}: ${bad.map((x) => JSON.stringify(x)).join(", ")} ${bad.length === 1 ? "is" : "are"} not ${def.min !== undefined || def.max !== undefined ? `numbers from ${def.min ?? "-∞"} to ${def.max ?? "∞"}, the range` : "numbers, the kind"} of "${name}"`,
      );
      continue;
    }
    axes.push({ name, values: values as (number | boolean)[] });
  }
  const count = axes.reduce((n, a) => n * a.values.length, 1);
  if (count > SWEEP_LIMIT) {
    return {
      tiles: [],
      errors: [
        ...errors,
        `sweep: ${axes.map((a) => a.values.length).join(" × ")} = ${count} pictures; ask for at most ${SWEEP_LIMIT}`,
      ],
    };
  }
  if (axes.length === 0) {
    return { tiles: [], errors };
  }
  let tiles: { label: string; params: Record<string, number | boolean> }[] = [
    { label: "", params: {} },
  ];
  for (const a of axes) {
    tiles = tiles.flatMap((t) =>
      a.values.map((x) => ({
        label: `${t.label}${t.label === "" ? "" : ", "}${a.name} = ${String(x)}`,
        params: { ...t.params, [a.name]: x },
      })),
    );
  }
  return { tiles, errors };
}

/** A library version made while planning a commit, not yet stored. */
interface Fresh {
  readonly version: LibraryVersion;
  readonly library: Library;
}

/** A beat after an edited one: the version it renders with, and its end. */
interface Later {
  readonly id: string;
  readonly library: number;
  readonly scene: string;
  /** The beat without its own copies of what the edit set, if it had any. */
  readonly beat?: Beat;
}

/**
 * A step with the names its props give replaced by what they picked:
 * "helix.r*" by "helix.r7". Only a whole string that is a picking name
 * is replaced, wherever it stands in the props.
 */
function withPicks(step: Step, picked: Readonly<Record<string, string>>): Step {
  const swap = (v: unknown): unknown =>
    typeof v === "string"
      ? (picked[v] ?? v)
      : Array.isArray(v)
        ? v.map(swap)
        : typeof v === "object" && v !== null
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)]))
          : v;
  if ("add" in step) {
    const items = [step.add]
      .flat()
      .map((n) =>
        typeof n === "string" || n.props === undefined
          ? n
          : { ...n, props: swap(n.props) as typeof n.props },
      );
    return { ...step, add: Array.isArray(step.add) ? items : items[0]! };
  }
  if ("set" in step && step.props !== undefined) {
    return { ...step, props: swap(step.props) as typeof step.props };
  }
  return step;
}

/** A beat validated where it would go, ready to store. */
interface Plan {
  readonly ok: true;
  /** As stored: a replacement carries the components it kept. */
  readonly beat: Beat;
  /** Where it goes: the end, or the place of the beat it replaces. */
  readonly index: number;
  readonly replaced: BeatEntry | undefined;
  readonly folded: Folded;
  readonly library: Library;
  /** The library version it renders with. */
  readonly version: number;
  /** Versions to store first, in order. */
  readonly fresh: readonly Fresh[];
  /** After a replacement, every later beat, checked again. */
  readonly later: readonly Later[];
  /**
   * For a new beat, the earlier beats its component changes reach: by
   * `"from": "start"`, or because none of them would look different.
   */
  readonly upgraded: readonly Later[];
  /** Whether a replacement's component changes carry on into later beats. */
  readonly carried: boolean;
  /** Components it took, unnamed, as scene_new carried them. */
  readonly taken: readonly string[];
  /** Carried components it dropped with null, which its commit forgets. */
  readonly dropped: readonly string[];
  readonly warnings: string[];
  /**
   * What it tells beside its warnings, which never count with them, so
   * never stop a checked commit: which earlier beats keep an older
   * version of a component, and which a replacement keeps.
   */
  readonly notes: string[];
  /** What `"from": "start"` brought from each component's first use. */
  readonly reach?: Reach;
  /** What it uses of the standard components (Checked's `standard`). */
  readonly standard: Readonly<Record<string, readonly string[]>> | undefined;
}

/**
 * What `"from": "start"` did: the components it brought to every beat
 * from each one's first use, and the beats it committed again with them.
 */
export interface Reach {
  readonly components: readonly string[];
  readonly beats: readonly string[];
}

interface Rejected {
  readonly ok: false;
  readonly errors: string[];
  readonly warnings: string[];
}

/** What a beat's "story" changed, as #name took it. */
interface Named {
  /** Whether the beat carried a "story" at all. */
  readonly story: boolean;
  /** A change to the lexicon took audio from committed lines. */
  readonly respeak: boolean;
  /** A new audience took audio from committed lines. */
  readonly retold: boolean;
  /** The sources card was turned on or off, restamping every beat. */
  readonly carded: boolean;
  readonly warnings: string[];
}

/**
 * The story's own lists as its readout gives them, entry by entry
 * (Session's #lists), and what the sources line says of them all.
 */
interface StoryLists {
  readonly pronounced: Entries;
  readonly pictures: Entries;
  /** The data the latest beat's components may import, by name. */
  readonly data: Entries;
  readonly sources: Entries;
  readonly sourcesTail: string;
}

/** The readout's lines for the story's own lists (listLines). */
interface ListLines {
  readonly pronounced: readonly string[];
  readonly pictures: readonly string[];
  readonly data: readonly string[];
  readonly sources: readonly string[];
  /** Entries that read as they did, counted: `2 pronunciations`. */
  readonly unchanged: readonly string[];
}

/**
 * The readout's lines for the story's own lists: whole, or, given the
 * lists as a change found them, what changed in each (#179).
 */
function listLines(now: StoryLists, was?: StoryLists): ListLines {
  if (was === undefined) {
    const cited = [...now.sources.values()];
    const tail = now.sourcesTail === "" ? [] : [now.sourcesTail];
    return {
      pronounced:
        now.pronounced.size === 0
          ? []
          : [`pronounced: ${[...now.pronounced.values()].join(" · ")}`],
      pictures:
        now.pictures.size === 0
          ? []
          : [
              `pictures (Image "src"): ${[...now.pictures.values()].join(" · ")}`,
            ],
      data:
        now.data.size === 0
          ? []
          : [
              `data (import "data:<name>"): ${[...now.data.values()].join(" · ")}`,
            ],
      sources:
        cited.length === 0
          ? []
          : [`sources (cite by id): ${[...cited, ...tail].join(" · ")}`],
      unchanged: [],
    };
  }
  const pronounced = entryChanges(was.pronounced, now.pronounced);
  const pictures = entryChanges(was.pictures, now.pictures);
  const data = entryChanges(was.data, now.data);
  const sources = entryChanges(was.sources, now.sources);
  return {
    pronounced: changedLines("pronounced", pronounced),
    pictures: changedLines("pictures", pictures),
    data: changedLines("data", data),
    sources: [
      ...changedLines("sources", sources),
      ...(now.sourcesTail === was.sourcesTail || now.sourcesTail === ""
        ? []
        : [`sources: ${now.sourcesTail}`]),
    ],
    unchanged: (
      [
        [pronounced.unchanged, "pronunciation"],
        [sources.unchanged, "source"],
        [pictures.unchanged, "picture"],
        [data.unchanged, "data set"],
      ] as const
    )
      .filter(([n]) => n > 0)
      .map(([n, one]) => counted(n, one)),
  };
}

/** The story as a change found it, for its readout (Session's #found). */
interface Before {
  /** Its beats; none when its lists could not be read. */
  readonly beats: readonly BeatEntry[];
  readonly lists: StoryLists;
}

/** The scene after the given beats, each folded with its own library. */
function sceneOf(
  beats: readonly BeatEntry[],
  library: (version: number) => Library,
): Scene {
  let scene = EMPTY_SCENE;
  for (const entry of beats) {
    scene = foldBeat(scene, entry.beat, library(entry.library)).end;
  }
  return scene;
}

/** What a commit changes in memory before its save (Session's #kept). */
interface Kept {
  readonly story: {
    readonly [
      K in
        | "title"
        | "description"
        | "poster"
        | "pronounce"
        | "sources"
        | "confidence"
        | "sourcesCard"
        | "audience"
        | "category"
    ]: SessionRecord[K] | undefined;
  };
  readonly beats: BeatEntry[];
  readonly libraries: number;
  readonly carried: Record<string, string>;
  readonly audio: readonly {
    readonly line: LineEntry;
    readonly speech: LineSpeech;
  }[];
}

/**
 * Notes on a compile error in an edited component that its line
 * numbers count in the source as edited, which the author never saw
 * whole.
 */
function editedLines(error: string, edited: readonly string[]): string {
  const name = edited.find((n) => error.startsWith(`library ${n}: line `));
  return name === undefined
    ? error
    : `${error} (lines count in ${name}'s source after your edits)`;
}

/**
 * Notes on a compile error in a component the beat took as carried,
 * unnamed, that it came from there, and how to be rid of it.
 */
function carriedLines(error: string, carried: readonly string[]): string {
  const name = carried.find((n) => error.startsWith(`library ${n}: `));
  return name === undefined
    ? error
    : `${error} (${name} is as scene_new carried it, since this beat did not name it: send edits or its whole source to fix it, or "${name}": null to leave it out)`;
}

/** What a plan is told besides its beat (Session's #plan). */
interface PlanOptions {
  /**
   * Given the beat's library as a draft keeps it once its edits apply:
   * its own components, edits applied, and null for each carried one it
   * dropped.
   */
  readonly resolved?: (library: unknown) => void;
}

/** A commit of a draft, as it goes in (Session's #forCommit). */
interface Committing {
  /** The draft as it was before this call. */
  readonly was: Draft;
  /** How many edits this call made to it. */
  readonly edits: number;
  /** What changed in the story since it was last checked, if anything. */
  readonly since?: string;
}

/** A draft committed, or refused, as its answer names it. */
function committedFrom(c: Committing): FromDraft {
  const line = firstLine(c.was.beat);
  return {
    id: c.was.id,
    edits: c.edits,
    ...(line === undefined ? {} : { line }),
    ...(c.since === undefined ? {} : { since: c.since }),
  };
}

/** A draft that this call left as it was. */
function unchangedFrom(d: Draft): FromDraft {
  const line = firstLine(d.beat);
  return {
    id: d.id,
    edits: 0,
    ...(line === undefined ? {} : { line }),
    unchanged: true,
  };
}

/**
 * A beat as a draft keeps it: the beat as sent, a patch resolved, with
 * its library as the plan resolved it (PlanOptions.resolved), none
 * when that holds nothing.
 */
function draftBody(
  beat: Readonly<Record<string, unknown>>,
  library: unknown,
): Record<string, unknown> {
  const { library: _, ...rest } = beat;
  return library === undefined ||
    (isPlainObject(library) && Object.keys(library).length === 0)
    ? rest
    : { ...rest, library };
}

/**
 * Why a call that commits may not carry what only a draft's answer
 * draws, or "draft" itself: none, or an error for each.
 */
function draftOnly(input: unknown): string[] {
  if (!isPlainObject(input)) {
    return [];
  }
  return DRAFT_ONLY.filter((k) => k in input).map(
    (k) =>
      `${k}: draws a draft's picture, and a commit draws none; send it beside "draft": true to draft this beat, or beside "draft": "<id>" to look at a draft`,
  );
}

/** A name as a pattern that matches it literally. */
function escapeRegExp(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Notes as a result carries them: none when there are none. */
function noted(notes: readonly string[]): { notes?: readonly string[] } {
  return notes.length === 0 ? {} : { notes };
}

function rejected(errors: string[]): Rejected {
  return { ok: false, errors, warnings: [] };
}

/** A picture's bytes as checked (images.ts), with the key they are stored under. */
interface CheckedPicture {
  readonly type: ImageType;
  readonly width: number;
  readonly height: number;
  /** The SHA-256 of its bytes, in hex. */
  readonly hex: string;
  readonly key: string;
}

/** Checks a picture's bytes, and the key they would be stored under. */
async function checkedPicture(
  bytes: Uint8Array,
): Promise<CheckedPicture | { error: string }> {
  const accepted = acceptImage(bytes);
  if ("error" in accepted) {
    return accepted;
  }
  // A copy in an ArrayBuffer of its own, as digest takes.
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  const hex = [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return { ...accepted, hex, key: imageKey(hex, accepted.type) };
}

/** A data: URL as an error names it: its type, never its data. */
function dataLabel(src: string): string {
  const head = /^data:[^,;]{0,40}/i.exec(src)?.[0] ?? "data:";
  return head === "data:" ? "a data: URL" : head;
}

/**
 * A warning as compared between a draft and its commit: its numbers
 * left out, since a change elsewhere in the beat may move a measurement
 * a little without bringing a fault of its own.
 */
function warningKey(warning: string): string {
  return warning.replace(/-?\d+(\.\d+)?/g, "#");
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * A new draft's id, "d" and six hex digits, none of `taken`: random, so
 * that an id from another story, or of a draft long gone, names no new
 * one.
 */
function newDraftId(taken: readonly string[]): string {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(3));
    const id = `d${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
    if (!taken.includes(id)) {
      return id;
    }
  }
}

/** A beat's first line of narration, if it has one. */
function firstLine(
  beat: Readonly<Record<string, unknown>>,
): string | undefined {
  const script = beat.script;
  if (!Array.isArray(script)) {
    return undefined;
  }
  for (const step of script) {
    if (isPlainObject(step) && typeof step.say === "string") {
      return step.say;
    }
  }
  return undefined;
}

/** The longest line a readout quotes whole; a longer one is cut. */
const QUOTED_LINE = 72;

/** A line as a readout quotes it: cut at a word past QUOTED_LINE. */
export function quotedLine(line: string): string {
  if (line.length <= QUOTED_LINE) {
    return line;
  }
  const cut = line.lastIndexOf(" ", QUOTED_LINE);
  return `${line.slice(0, cut > QUOTED_LINE / 2 ? cut : QUOTED_LINE)}…`;
}

/**
 * The text a draft's "edits" change: its JSON one step per line, as
 * scene_get shows a committed beat's, or whole, for a beat that never
 * had a list of steps.
 */
function draftText(body: Readonly<Record<string, unknown>>): string {
  return Array.isArray(body.script)
    ? beatText(body as unknown as Beat)
    : JSON.stringify(body);
}

/**
 * What changed in the committed beats since a draft was stamped with
 * them (Draft.beats), in words, or undefined when nothing did.
 */
function sceneSince(
  then: readonly string[],
  now: readonly BeatEntry[],
): string | undefined {
  const was = new Map(
    then.map((s) => {
      const at = s.indexOf("@");
      return [s.slice(0, at), s.slice(at + 1)];
    }),
  );
  const ids = new Set(now.map((b) => b.id));
  const said = (list: readonly string[], done: string): string =>
    `${list.join(", ")} ${list.length === 1 ? "was" : "were"} ${done}`;
  const removed = [...was.keys()].filter((id) => !ids.has(id));
  const replaced = now
    .filter((b) => was.has(b.id) && was.get(b.id) !== b.committed)
    .map((b) => b.id);
  const committed = now.filter((b) => !was.has(b.id)).map((b) => b.id);
  const parts = [
    ...(committed.length === 0 ? [] : [said(committed, "committed")]),
    ...(replaced.length === 0 ? [] : [said(replaced, "replaced")]),
    ...(removed.length === 0 ? [] : [said(removed, "removed")]),
  ];
  return parts.length === 0 ? undefined : parts.join(" and ");
}

/** The most words a draft draws the beat at. */
const MOMENTS_LIMIT = 11;

/**
 * The words a draft is asked to draw the beat at: none, one word as a
 * step's "at" names it, or a list of them.
 */
function checkWords(at: unknown): {
  words: readonly string[];
  /** Why some or all were not taken, as warnings. */
  told: string[];
} {
  if (at === undefined) {
    return { words: [], told: [] };
  }
  const usage = `at: a word of the beat's narration, as a step's "at" names it ("spiral", "spiral#2", "l2:spiral", "start", "end"), or a list of them, such as ["opens", "cut"]: the draft's picture is the beat as each begins, then its end`;
  const words = typeof at === "string" ? [at] : at;
  if (
    !Array.isArray(words) ||
    words.length === 0 ||
    !words.every((w) => typeof w === "string" && w !== "")
  ) {
    return {
      words: [],
      told: [
        `${usage}; got ${JSON.stringify(at)}, so the picture is the beat's end alone`,
      ],
    };
  }
  if (words.length > MOMENTS_LIMIT) {
    return {
      words: (words as string[]).slice(0, MOMENTS_LIMIT),
      told: [
        `at: ${words.length} words, so the picture is drawn at the first ${MOMENTS_LIMIT}; ask for at most ${MOMENTS_LIMIT}, and film the beat once it is committed to see more of its motion`,
      ],
    };
  }
  return { words: words as string[], told: [] };
}

/** The nodes a draft or frame is asked to list the parts of. */
function partNames(
  parts: unknown,
): { names: readonly string[] } | { errors: string[] } | {} {
  if (parts === undefined) {
    return {};
  }
  const names = typeof parts === "string" ? [parts] : parts;
  if (
    !Array.isArray(names) ||
    names.length === 0 ||
    !names.every((n) => typeof n === "string" && n !== "")
  ) {
    return {
      errors: [
        `parts: the id of a node, or a list of ids, such as ["helix"]: every keyed element each draws is listed with where it is drawn; got ${JSON.stringify(parts)}`,
      ],
    };
  }
  return { names: names as string[] };
}

function hasComponents(
  library: Readonly<Record<string, string | null>>,
): boolean {
  return Object.keys(library).length > 0;
}

/**
 * The session modules and data a component's or module's source
 * imports, as written: `from "./palette"` and `from "data:coasts"`
 * (moduleImports reads compiled code).
 */
function sourceImports(source: string): string[] {
  const out = new Set<string>();
  for (const m of source.matchAll(
    /\bfrom\s+["'](?:\.\/([a-z][A-Za-z0-9]*)(?:\.ts)?|(data:[A-Za-z0-9][A-Za-z0-9._-]*))["']/g,
  )) {
    out.add(m[1] ?? m[2]!);
  }
  return [...out];
}

/**
 * A mark of a library entry's source, as notes compare two: a
 * component's or module's digest of its text (sourceHash), and data's
 * of its JSON (data.ts's dataHash), as the readout gives it.
 */
function entryMark(name: string, source: string): string {
  return isDataName(name) ? dataHash(source) : sourceHash(source);
}

/**
 * Why a file's text is not JSON, from what JSON.parse said, as where in
 * the file, never with any of its text.
 */
function notJson(err: unknown): string {
  const message = err instanceof Error ? err.message : "";
  const place = /line (\d+) column (\d+)/.exec(message);
  const at = /position (\d+)/.exec(message);
  return `is not JSON${place !== null ? `: it breaks at line ${place[1]}, column ${place[2]}` : at !== null ? `: it breaks at character ${at[1]}` : ""}; data is read as one JSON value`;
}

/**
 * A replacement is the whole beat, except that components it leaves
 * out are kept from the beat it replaces. Later beats may use them, and
 * a replacement written to fix a script should not have to carry its
 * components again.
 */
function keepComponents(beat: Beat, replaced: Beat): Beat {
  if (replaced.library === undefined || !hasComponents(replaced.library)) {
    return beat;
  }
  return { ...beat, library: { ...replaced.library, ...beat.library } };
}

/**
 * The later beats, after `index`, that committed a copy of their own of
 * a component `sets` gives, differing from it, by component.
 */
function supersededLater(
  sets: Readonly<Record<string, string>>,
  beats: readonly BeatEntry[],
  index: number,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [name, source] of Object.entries(sets)) {
    const ids = beats
      .slice(index + 1)
      .filter((b) => {
        const own = b.beat.library?.[name];
        return own !== undefined && own !== source;
      })
      .map((b) => b.id);
    if (ids.length > 0) {
      out[name] = ids;
    }
  }
  return out;
}

/**
 * A beat with its own copies of what `sets` gives made to agree with
 * it. A copy goes when the version the beat builds on, whose sources
 * are `had`, has what `sets` gives already, as a later beat's gives way
 * to a replacement's; otherwise it becomes what `sets` gives, as in the
 * beat that brought the component in, which a change from the start
 * reaches back to.
 */
function withSets(
  beat: Beat,
  sets: Readonly<Record<string, string>>,
  had: Readonly<Record<string, string>>,
): Beat {
  const lib = beat.library;
  if (lib === undefined) {
    return beat;
  }
  const out: Record<string, string | null> = {};
  let changed = false;
  for (const [name, source] of Object.entries(lib)) {
    const to = sets[name];
    if (to === undefined || to === source) {
      out[name] = source;
      continue;
    }
    changed = true;
    if (had[name] !== to) {
      out[name] = to;
    }
  }
  if (!changed) {
    return beat;
  }
  const { library: _, ...rest } = beat;
  return hasComponents(out) ? { ...rest, library: out } : rest;
}

/** What a readout says of later beats whose own copies gave way. */
function supersededNote(
  name: string,
  ids: readonly string[],
  replaced: string,
  all: readonly string[],
): string {
  const one = ids.length === 1;
  return `${name}: ${beatList(ids, all)} had ${one ? "a copy" : "copies"} of ${name} of ${one ? "its" : "their"} own, older than this one; from ${replaced} on every beat draws this ${name}, and ${one ? "it was" : "they were"} checked again with it`;
}

function sameComponents(
  a: Readonly<Record<string, string | null>> | undefined,
  b: Readonly<Record<string, string | null>> | undefined,
): boolean {
  const x = Object.entries(a ?? {});
  return (
    x.length === Object.keys(b ?? {}).length &&
    x.every(([name, source]) => b?.[name] === source)
  );
}

/**
 * The lines of a replacement, keeping the audio of every line whose
 * text has not changed. Lines match by text, since a line inserted
 * before them renumbers them. A kept line keeps its audio even when a
 * neighbor changed: neighbors only shape the prosody at the joins, and
 * speaking it again would cost a request and change a reading the user
 * has already heard, for a difference that is hard to hear. It keeps
 * the voice that made it too, even one that is no longer the story's:
 * a line is never voiced again because the story's voice changed.
 */
function keepSpeech(
  old: readonly LineEntry[],
  lines: readonly Line[],
): LineEntry[] {
  const spoken = old.filter((l) => l.audio !== undefined);
  return lines.map((line) => {
    const out = lineEntry(line);
    // The line as written, markup and all: a new pronunciation is new
    // speech, though its caption is the same.
    const i = spoken.findIndex((o) => writtenOf(o) === writtenOf(line));
    const kept = i < 0 ? undefined : spoken.splice(i, 1)[0];
    if (kept !== undefined) {
      putSpeech(out, speechOf(kept));
    }
    return out;
  });
}

/** A line's speech: its audio, its timing, and the voice that made them. */
type LineSpeech = Pick<LineEntry, "audio" | "alignment" | "voice" | "model">;

/** The speech a line has, as fields present only where it has them. */
function speechOf(line: LineEntry): LineSpeech {
  return {
    ...(line.audio === undefined ? {} : { audio: line.audio }),
    ...(line.alignment === undefined ? {} : { alignment: line.alignment }),
    ...(line.voice === undefined ? {} : { voice: line.voice }),
    ...(line.model === undefined ? {} : { model: line.model }),
  };
}

/** Gives a line the speech of another, whole. */
function putSpeech(line: LineEntry, speech: LineSpeech): void {
  clearSpeech(line);
  Object.assign(line, speech);
}

/** Takes a line's speech away, whole, to be voiced again. */
function clearSpeech(line: LineEntry): void {
  delete line.audio;
  delete line.alignment;
  delete line.voice;
  delete line.model;
}

/** A folded line as the record keeps it, before it has speech. */
function lineEntry(line: Line): LineEntry {
  return {
    id: line.id,
    text: line.text,
    ...(line.say === undefined ? {} : { say: line.say }),
  };
}

function noBeatToReplace(id: string, beats: readonly BeatEntry[]): string {
  return beats.length === 0
    ? `replace: nothing has been committed yet, so there is no beat "${id}" to replace; leave out "replace" to commit the first beat`
    : `replace: there is no beat "${id}"; the beats are b1 to ${beats.at(-1)!.id}`;
}

/**
 * What a note says of components a beat changes that an earlier beat
 * would draw otherwise, though not as it rests: at a value one of its
 * controls can take, or under other part names.
 */
function unlikeNote(
  unlike: { readonly differs: string; readonly names: readonly string[] },
  own: string,
): string {
  const one = unlike.names.length === 1;
  const list = listOf(unlike.names);
  return `${list} ${one ? "changes" : "change"} in ${own}, and ${unlike.differs} would not draw exactly the same with the new ${one ? "one" : "ones"}: at a value its controls, drags or clocks can take, or under other part names. So the beats before ${own} keep the ${list} they were committed with. To bring every beat from ${one ? `${list}'s` : "each one's"} first use to the new ${one ? "one" : "ones"}, "from": "start" goes beside the beat and its "library"; once it is committed, {"from": "start"} alone does it`;
}

/** What to do when a change from the start would break a beat. */
function reachHint(components: readonly string[], first: string): string {
  const one = components.length === 1;
  return `"from": "start" brings ${listOf(components)} to every beat from ${first}, ${one ? "its" : "the"} first use, on, and each must still work with ${one ? "it" : "them"}; nothing was committed. Change ${one ? "it" : "them"} so they do, or send the change with a beat and without "from", to hold from that beat on only`;
}

/** What to do when an edit would break the beats after it. */
function laterHint(id: string): string {
  return `the beats after ${id} stay as they were committed and must still work after it. Keep in ${id} what they use (the nodes, params and components named above), or, to rewrite them as well, remove them from the latest back with scene_remove_beat, replace ${id}, and commit them again`;
}

function notLatest(id: string, beats: readonly BeatEntry[]): string {
  const after = beats
    .slice(beats.findIndex((b) => b.id === id) + 1)
    .map((b) => b.id);
  const latest = after.at(-1)!;
  const rest =
    after.length === 1 ? `${latest} builds` : `${after[0]} to ${latest} build`;
  return `${id} is not the latest beat, and only the latest can be removed: ${rest} on it. To fix ${id}, replace it: scene_beat with "replace": "${id}" and the whole beat, or "edits" to it. To take beats back, remove them one at a time from the latest, ${latest}.`;
}

/**
 * A store's failure to keep a change, which the change was taken back
 * out of memory for: unlike a failure to check it, sending it again
 * may well succeed.
 */
class NotStored extends Error {
  constructor(cause: unknown) {
    super("the change could not be stored", { cause });
    this.name = "NotStored";
  }
}

/**
 * What the model is told of VizMode's own failure before a change was
 * made (Session's #failed): what failed, that nothing changed, that the
 * fault is VizMode's, and what to do. Never the error itself.
 */
export function failedBefore(
  doing: "submit" | "draft" | "remove",
  stored: boolean,
  beat?: string,
): string {
  const report = "if it fails again, report it with scene_feedback";
  if (doing === "draft") {
    return `VizMode failed while checking this draft, a fault in VizMode and not in the beat; nothing was kept or committed. Try the change another way, and ${report}.`;
  }
  if (doing === "remove") {
    const what = beat ?? "the beat";
    return stored
      ? `VizMode could not store the removal of ${what}, so ${what} is still there. That is a fault in VizMode: try once more; ${report}.`
      : `VizMode failed while removing ${what}, so ${what} is still there. That is a fault in VizMode: try once more; ${report}.`;
  }
  return stored
    ? `VizMode could not store this beat, so nothing was committed. That is a fault in VizMode, not in the beat: send it once more; ${report}.`
    : `VizMode failed while checking this beat, so nothing was committed. That is a fault in VizMode, not in the beat: try the change another way; ${report}.`;
}

const EMPTY_LIBRARY: LibraryVersion = { version: 0, sources: {}, compiled: {} };

/**
 * The states a committed beat shows, for comparing how two versions
 * draw it: where it starts, each step's, and three points along each
 * change of a number between steps, where an animation passes through
 * values no step rests at, a stage between two that are drawn.
 */
function statesShown(folded: Folded): Scene[] {
  const out: Scene[] = [folded.start];
  let prev = folded.start;
  for (const next of folded.states) {
    if (next === prev) {
      continue;
    }
    const moving = Object.entries(next.params).flatMap(([name, def]) => {
      const a = paramValue(prev.params[name]);
      const b = paramValue(def);
      return typeof a === "number" && typeof b === "number" && a !== b
        ? [{ name, def, a, b }]
        : [];
    });
    for (const t of moving.length === 0 ? [] : [0.25, 0.5, 0.75]) {
      const params = { ...next.params };
      for (const { name, def, a, b } of moving) {
        params[name] = { ...def, value: a + (b - a) * t } as ParamDef;
      }
      out.push({ ...next, params });
    }
    out.push(next);
    prev = next;
  }
  return out;
}

/**
 * Beats for a message, in order: a run of consecutive ones of `all` as
 * "b4–b6", others listed, "b2, b4 and b6".
 */
function beatList(ids: readonly string[], all: readonly string[]): string {
  const runs: string[][] = [];
  for (const id of ids) {
    const run = runs.at(-1);
    if (run !== undefined && all.indexOf(id) === all.indexOf(run.at(-1)!) + 1) {
      run.push(id);
    } else {
      runs.push([id]);
    }
  }
  const named = runs.map((r) =>
    r.length === 1 ? r[0]! : `${r[0]}–${r.at(-1)}`,
  );
  return named.length === 1
    ? named[0]!
    : `${named.slice(0, -1).join(", ")} and ${named.at(-1)!}`;
}

/** Names in a sentence: "Disc", "Disc and Gear", "Disc, Gear and Pipe". */
function listOf(names: readonly string[]): string {
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
}

async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(bytes)]
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** A story's poster as a beat names it, and as the record keeps it. */
export interface Poster {
  /** The beat; a beat that names none means itself. */
  readonly beat?: string;
  /** A word of its narration, "start" or "end"; none means its end. */
  readonly at?: string;
}

/** The poster a beat's input names, if any. */
function posterOf(input: unknown): Poster | undefined {
  const story = (input as { story?: { poster?: Poster } } | null)?.story;
  return story?.poster;
}

/** The readout's line for the poster, after the story's name. */
function posterLine(
  p:
    | { readonly beat: string; readonly at: string; readonly chosen: boolean }
    | undefined,
  full: boolean,
): string {
  if (p === undefined) {
    return "";
  }
  const moment = p.at === "end" ? `${p.beat}'s end` : `${p.beat} at "${p.at}"`;
  return p.chosen
    ? `poster: ${moment}\n`
    : full
      ? `poster: ${moment}, the latest beat's; choose one with "story": {"poster": {"beat", "at"}} when one moment shows the story best\n`
      : `poster: ${moment}, the latest beat's, until one is chosen\n`;
}

/**
 * Keeps the viewer settings a view reports and tells every live viewer.
 * They are the person's, not the session's, so they stay out of the
 * session's events and out of what Claude reads.
 */
export async function savePrefs(
  host: Host,
  event: {
    readonly captionsOn?: boolean | undefined;
    readonly muted?: boolean | undefined;
  },
): Promise<void> {
  if (
    host.prefs === undefined ||
    typeof event.captionsOn !== "boolean" ||
    typeof event.muted !== "boolean"
  ) {
    return;
  }
  const prefs = { captionsOn: event.captionsOn, muted: event.muted };
  await host.prefs.save(prefs);
  host.channel.broadcast({ type: "prefs", ...prefs });
}

/**
 * When a beat that opens on an empty frame first shows something: a
 * third of the way into its earliest entrance (its first item's, when
 * staggered), or undefined when the beat opens on a picture already.
 */
function firstShowing(folded: Folded, schedule: Schedule): number | undefined {
  if (folded.start.nodes.length > 0) {
    return undefined;
  }
  let first: number | undefined;
  for (const change of schedule.changes) {
    if (change.cue.nodes.length === 0) {
      continue;
    }
    const span = change.items?.[0] ?? change;
    const t = span.start + (span.end - span.start) / 3;
    first = first === undefined ? t : Math.min(first, t);
  }
  return first === undefined || first <= 0 ? undefined : first;
}
