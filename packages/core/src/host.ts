/**
 * What a host provides to the core: storage, a channel to viewers,
 * compilation and isolation of component code, rasterizing, speech.
 * The local host implements these with files, WebSockets, esbuild,
 * node:vm and resvg; the Cloudflare host with a Durable Object, R2,
 * Sucrase, Dynamic Workers running engine jobs, and resvg-wasm. The
 * core never knows which.
 */

import type { Library } from "@vizmode/scene/fold";
import type { Shaper } from "@vizmode/scene";
import type { Catalog } from "./catalog.ts";
import type { Engine } from "./jobs.ts";
import type { SeriesKeeper } from "./series.ts";
import type { Concurrency } from "./speech.ts";
import type { Voice, VoiceCatalog } from "./voices.ts";
import type {
  Draft,
  SessionRecord,
  ViewerEvent,
  ViewerMessage,
} from "./session.ts";

/** Persists one session's record. Writes are appends or whole-file puts. */
export interface SessionStore {
  load(): Promise<SessionRecord | null>;
  save(record: SessionRecord): Promise<void>;
  putAsset(key: string, bytes: Uint8Array, type: string): Promise<void>;
  getAsset(key: string): Promise<{ bytes: Uint8Array; type: string } | null>;
  /**
   * Appends to the session's event log. Several server processes may
   * serve one session (a host can start more than one), so events are an
   * append-only log any of them can add to, not part of the record.
   */
  appendEvent(event: ViewerEvent): Promise<void>;
  readEvents(): Promise<ViewerEvent[]>;
  clearEvents(): Promise<void>;
  /**
   * Components scene_new carried in that no beat has committed yet, by
   * name. A host whose session can leave memory between the two, as a
   * Durable Object can be evicted, or whose server restarts, keeps them
   * here; without these the session keeps them in memory only.
   */
  loadCarried?(): Promise<Record<string, string>>;
  /** Replaces what is carried, whole; an empty record clears it. */
  saveCarried?(carried: Readonly<Record<string, string>>): Promise<void>;
  /**
   * The story's drafts, oldest first, kept beside its record for the
   * same reason: a draft outlives a restart or an eviction. A host
   * without these keeps them in memory only.
   */
  loadDrafts?(): Promise<readonly Draft[]>;
  /** Replaces the drafts, whole; an empty list forgets them. */
  saveDrafts?(drafts: readonly Draft[]): Promise<void>;
}

/** Pushes committed changes to every viewer of the session. */
export interface ViewerChannel {
  broadcast(message: ViewerMessage): void;
  /** How many viewers are connected now. */
  viewers(): number;
}

/** A compile failure, located in the component's source. */
export interface CompileDiagnostic {
  readonly line: number;
  readonly column: number;
  readonly message: string;
}

/**
 * Turns a component's TypeScript into CommonJS
 * that requires only "vizmode".
 */
export interface Compiler {
  compile(
    name: string,
    source: string,
  ): Promise<{ code: string } | { errors: readonly CompileDiagnostic[] }>;
}

/**
 * Loads compiled component modules into a library, in whatever
 * isolation the host offers. Throws an Error whose message names the
 * component when a module fails to load or does not export a component.
 */
export interface ModuleLoader {
  load(modules: ReadonlyMap<string, string>): Library;
}

/** Rasterizes SVG to PNG. */
export interface Rasterizer {
  png(svg: string): Promise<Uint8Array>;
}

/** Character timing for synthesized speech, in seconds from the start. */
export interface Alignment {
  readonly chars: readonly string[];
  readonly starts: readonly number[];
  readonly ends: readonly number[];
}

export interface Speech {
  readonly audio: Uint8Array;
  readonly type: string;
  readonly alignment: Alignment;
  /** The account's requests open as the service answered, if it said. */
  readonly concurrency?: Concurrency;
}

/**
 * How a voice takes a word's pronunciation (pronounce.ts): "ipa", the
 * sounds in IPA, sent in slashes inside double quotes ("/ɑːn/"), with a
 * respelling where no IPA is given; "respelling", a respelling only;
 * "none", neither, so the word goes as written.
 */
export type Pronunciation = "ipa" | "respelling" | "none";

/** What a line is spoken with, besides its text. */
export interface SpeechContext {
  /**
   * The voice to speak in, the story's, from the voice catalog
   * (voices.ts): the provider is asked for its id on its model.
   */
  readonly voice: Voice;
  /** The lines either side, which shape the prosody across the joins. */
  readonly previous?: string;
  readonly next?: string;
  /**
   * How fast to speak, as a multiple of the voice's own pace: below
   * 1 slower, for a young audience. Absent is 1.
   */
  readonly speed?: number;
}

/**
 * Speaks a line, in whichever voice the request names: a speech
 * service, with none of its own. Which voice a story is told in, how
 * that voice takes a pronunciation, and the name its audio is cached
 * under are the catalog's (voices.ts).
 */
export interface TTSProvider {
  speak(text: string, context: SpeechContext): Promise<Speech>;
}

/**
 * New speech admitted against what the person may have voiced, for a
 * host that meters it (the hosted service, where voice costs money).
 * Without one, every line is voiced. Past what is admitted, a line is
 * never voiced and nothing breaks: it plays with captions, and the
 * model reads why in the readout. Narration already made always plays.
 */
export interface SpeechMeter {
  /**
   * Asked once as a beat's narration starts, with the characters its
   * lines without audio would take (speechCharacters): how many may be
   * voiced now. `asked` is narration the owner asked for by hand
   * (Session.narrateStory, or a download that needs the voice), which
   * their "Narrate new beats" being off does not hold back.
   */
  admit(
    characters: number,
    options?: { readonly asked?: boolean },
  ): Promise<SpeechGrant>;
  /**
   * The readout's voice line for the model: why new lines are not voiced
   * now and what the user can do, or how many minutes of voice are left
   * when few are; undefined otherwise.
   */
  note(): string | undefined;
  /** Whether new lines are held back now, so they play with captions. */
  paused?(): boolean;
  /**
   * Where the person's voice minutes stand, as last known, for the
   * player of their own story; undefined until known.
   */
  minutes?(): VoiceMinutes | undefined;
  /** Asks where they stand afresh, as a view of the story opening does. */
  refresh?(): Promise<void>;
}

/**
 * The person's voice minutes, where a host meters them, as the player
 * of their own story says them: how many are left, and whether that is
 * low or none.
 */
export interface VoiceMinutes {
  /** `low` at a few stories' worth or fewer; `out` at none. */
  readonly state: "ok" | "low" | "out";
  /** Characters left, of every kind of minute, less what is being voiced. */
  readonly left: number;
  /** Of them, the month's free characters left. */
  readonly free: number;
  /** The characters free this month. */
  readonly allowance: number;
  /** Characters a minute, as minutes are counted. */
  readonly perMinute: number;
  /** When the free minutes refill, as an ISO time. */
  readonly refillsAt: string;
  /** Whether the person may buy minutes. */
  readonly buy: boolean;
  /** About how many typical stories what is left narrates. */
  readonly stories: number;
  /** Where the person gets more: the site's Account page, at its minutes. */
  readonly account: string;
}

/**
 * Why a line has no narration, as the story keeps it on the line
 * (LineEntry.unnarrated), so the player can say why and nothing voices
 * it behind the owner's back (notebooks/costs.md, 2026-12-11):
 *
 * - `out`: the owner's voice minutes ran out;
 * - `off`: the owner's "Narrate new beats" was off;
 * - `sandbox`: committed through the hosted sandbox endpoint, which
 *   never voices;
 * - `none`: the host had no voice, as a local install without a
 *   speech key;
 * - `failed`: its speech failed, or waited on the hourly limit: the
 *   one reason VizMode voices it again on its own.
 *
 * Only new beats are voiced without being asked. A line marked any
 * other way is voiced only when the owner asks (Session.narrateStory).
 */
export type Unnarrated = "out" | "off" | "sandbox" | "none" | "failed";

/**
 * The story's narration as its owner's player shows it: the lines with
 * none, why, what narrating them would take, and a request to narrate
 * it under way. Given only to the owner's own views; a visitor's never
 * carry it.
 */
export interface ViewerVoice {
  /** Whether this host makes speech for the view's requests. */
  readonly speaks: boolean;
  /** Lines with no narration and none on its way. */
  readonly missing: number;
  /**
   * Of them, how many for each reason; `unknown` for lines committed
   * before reasons were kept.
   */
  readonly why: Readonly<Partial<Record<Unnarrated | "unknown", number>>>;
  /**
   * Lines narrated in a voice other than the story's, as after its voice
   * changed; absent for none. They play, in the voice that made them,
   * and are narrated again in the story's only when the owner asks.
   */
  readonly otherVoice?: number;
  /**
   * What narrating the lines with none, and those in another voice,
   * would send the voice, in characters.
   */
  readonly characters: number;
  /** The owner's request to narrate the story, while it is under way. */
  readonly narrating?: { readonly done: number; readonly total: number };
  /** The owner's voice minutes, where the host meters them and knows them. */
  readonly minutes?: VoiceMinutes;
}

/** What a meter admitted for one beat's narration. */
export interface SpeechGrant {
  /** How many characters may be voiced, at most those asked. */
  readonly characters: number;
  /**
   * Why fewer were admitted than asked, as the lines left out keep it:
   * `out` of minutes, narration `off`, or `failed`, for a limit that
   * passes on its own. Absent when all were admitted.
   */
  readonly held?: "out" | "off" | "failed";
  /** Told the characters of each line as it is voiced. */
  voiced(characters: number): void;
  /** Told once the beat's speech is over, so what went unspoken is given back. */
  done(): void;
}

/** The viewer settings a person chooses, the same in every view. */
export interface ViewerPrefs {
  readonly captionsOn: boolean;
  readonly muted: boolean;
}

/**
 * A report Claude filed with scene_feedback. A local install records
 * the first four; a hosted service adds whose it was and what it was
 * about, so that a report read weeks later leads back to its story.
 */
export interface FeedbackEntry {
  readonly session: string;
  readonly beat: string;
  readonly message: string;
  readonly at: string;
  /** The person's opaque id, never their email. */
  readonly person?: string;
  /** The MCP client's name, such as claude-ai, when it said. */
  readonly client?: string;
  /** The story's title and length when the report was filed. */
  readonly title?: string;
  readonly beats?: number;
}

/**
 * Where a host keeps feedback, and whether VizMode's developers see it
 * there. A local install keeps it on the user's computer, which reaches
 * no one unless the user shares it; a hosted service can send it where
 * the developers read it.
 */
export interface FeedbackSink {
  record(entry: FeedbackEntry): Promise<{
    /**
     * Where it was kept, for the user: a file on their computer, or,
     * when it reaches the developers, the rest of "it is kept …".
     */
    readonly where: string;
    /** Whether the developers will see it without the user's help. */
    readonly reachesDevelopers: boolean;
  }>;
}

/** Where a host keeps viewer settings: per person, not per session. */
export interface PrefsStore {
  load(): Promise<ViewerPrefs | null>;
  save(prefs: ViewerPrefs): Promise<void>;
}

export interface Host {
  readonly store: SessionStore;
  readonly channel: ViewerChannel;
  readonly compiler: Compiler;
  readonly rasterizer: Rasterizer;
  /**
   * Where components load and scenes are evaluated: in this process
   * (engine.ts's inProcessEngine, with a ModuleLoader), or elsewhere,
   * for a host that must not load the evaluator (jobs.ts).
   */
  readonly engine: Engine;
  /**
   * The evaluator's shaper, where the engine runs in this process, for
   * what is drawn here beside it, such as a video's captions.
   */
  readonly shaper?: Shaper;
  /** Null when no speech service is configured: viewers show captions. */
  readonly tts: TTSProvider | null;
  /**
   * Set for a request through the hosted sandbox endpoint, which never
   * voices (its tts is null): the lines it commits are kept as made
   * there (Unnarrated `sandbox`), and the views watching the story are
   * told nothing of voice from it.
   */
  readonly sandbox?: boolean;
  /**
   * The voices a story may be told in, and the default for a story that
   * names none: VizMode's catalog (voices.ts's VOICES) unless given. A
   * local developer's VIZMODE_VOICE gives the catalog another default,
   * and tests give voices of their own.
   */
  readonly voices?: VoiceCatalog;
  /**
   * What new speech is admitted against, where voice is metered; undefined
   * where it is not, or not for the request at hand.
   */
  readonly meter?: SpeechMeter | undefined;
  /**
   * Wakes the session later to voice again lines whose speech failed
   * for a reason that may pass, for a host that can wake a session no
   * longer in memory (the hosted service's alarm). It is told each time
   * such a failure leaves lines silent, chooses when by retry.ts's
   * voiceRetryDelay, and then calls Session.narrate. Without it, the
   * session tries again on a timer of its own while it is in memory.
   */
  voiceLater?(): void;
  /** Opens or focuses a viewer for the session, when the host can. */
  openViewer?(): Promise<void>;
  /** Records a diagnostic line, such as what a viewer could not do. */
  log?(line: string): void;
  /**
   * Records a fault in VizMode, its stack included, on the server's
   * error log, for VizMode's developers; the model is told in words,
   * apart (faults.ts). Without it, faults go to `log`.
   */
  fault?(line: string): void;
  /** The id of the viewer build on disk now, for viewers to compare. */
  viewerBuild?(): string | undefined;
  /**
   * Captions and sound as the person last set them in any view, so a
   * change in one view reaches the others. Without it, each view keeps
   * its own.
   */
  readonly prefs?: PrefsStore;
  /** Where scene_feedback reports go. */
  readonly feedback?: FeedbackSink;
  /**
   * The person's series, which a beat's "story": {"series"},
   * scene_series and scene_series_change read and change (series.ts):
   * locally beside the sessions on disk, hosted in the person's studio.
   * Without it, the story is in no series and asking for one is
   * refused.
   */
  readonly series?: SeriesKeeper;
  /**
   * Fetches the pictures beats give by https address. Without it, or
   * not for the request at hand (the hosted service's sandbox), a beat
   * shows pictures given as data or stored by name alone, and the
   * guides and errors say so (images.ts's pictureReach).
   */
  readonly images?: ImageFetcher | undefined;
  /**
   * Reads pictures from the person's own computer, where the server
   * runs on it: a beat's file: addresses, and the person's
   * `vizmode image`. Absent on the hosted service, which refuses a
   * file: address. An error about a picture names files only where
   * this is.
   */
  readonly imageFiles?: ImageFileReader;
  /**
   * The catalog of assets (catalog.ts), the anatomy figures among them:
   * where a story finds one by what it shows, and where a name a beat
   * draws for the first time takes its current version, which the
   * story then keeps (notebooks/assets.md). Without it, a story draws
   * the figures this build was made with, and finds none by search.
   */
  readonly catalog?: Catalog;
  /**
   * Reads a story's data from a file on the person's own computer, a
   * beat's `"data": {"coasts": {"file": "/abs/coasts.json"}}`, where
   * the server runs on it, so the data's bytes never pass through the
   * model. Absent on the hosted service, which refuses a path and asks
   * for the JSON itself (data.ts).
   */
  readonly dataFiles?: DataFileReader;
  /**
   * Admits one picture that comes in from outside VizMode as data (a
   * beat's data: URL, or scene_picture), where pictures are metered:
   * null, or why not, in words for the model. Without it, every one is
   * admitted. A fetch is admitted by the fetcher itself.
   */
  admitPicture?(): Promise<string | null>;
  /**
   * Parts of the readout, and steps after a change is stored, to fail
   * on purpose, by name (snapshot.ts's READOUT_PARTS, session.ts's
   * AFTER_COMMIT and its readout's "fold", "engine" and "events"): for
   * the tests that prove a failure there never reads as a failed
   * change. Never set outside tests.
   */
  readonly faults?: readonly string[];
}

/**
 * Fetches a picture from the web for a beat that names it by URL. It
 * must reach only public addresses, follow few redirects, stop at the
 * size a picture may be (images.ts), and throw an Error whose message
 * says what went wrong in words for Claude. Whether the bytes are a
 * picture is checked after, by the session, the same for every host.
 */
export interface ImageFetcher {
  fetch(url: string): Promise<Uint8Array>;
}

/**
 * Reads a story's data a beat gives by a file's absolute path, from
 * the computer the server runs on, as ImageFileReader reads a picture:
 * only a regular file no larger than data may be (data.ts's
 * MAX_DATA_BYTES), read as UTF-8 text, and an Error whose message says
 * what went wrong in words for Claude, never with the file's contents.
 * Whether the text is JSON is the session's to check, the same for
 * every host.
 */
export interface DataFileReader {
  /** The file's text, and its path as this computer writes it. */
  read(path: string): Promise<{ readonly text: string; readonly path: string }>;
}

/**
 * Reads a picture a beat gives by an absolute file: address, from the
 * computer the server runs on. It must read only a regular file no
 * larger than a picture may be (images.ts), and, before the rest of
 * it, check that its first bytes begin a picture (imageSignature), so
 * that nothing else is read; and throw an Error whose message says
 * what went wrong in words for Claude, never with the file's contents.
 * The session checks the bytes after, the same for every picture.
 */
export interface ImageFileReader {
  /** The file's bytes, and its path as this computer writes it. */
  read(
    url: string,
  ): Promise<{ readonly bytes: Uint8Array; readonly path: string }>;
}
