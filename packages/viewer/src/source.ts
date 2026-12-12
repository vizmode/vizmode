/**
 * Where a viewer gets its session: the beats, the narration audio, live
 * updates, and where it sends what the user does. The browser page
 * talks to the local server over HTTP and a WebSocket; the in-chat view
 * talks to the MCP server through the host, the only way hosts like
 * Claude Desktop let it reach its server.
 */

import type {
  BeatEntry,
  LibraryVersion,
  ViewerEvent,
  ViewerMessage,
  ViewerVoice,
} from "@vizmode/core";

export interface SessionState {
  readonly id: string;
  readonly beats: readonly BeatEntry[];
  readonly libraries: readonly LibraryVersion[];
  readonly played: readonly string[];
  /** Whether the session speaks; without it there is no narration to wait for. */
  readonly speech: boolean;
  /**
   * The lines whose voice is on its way, as `beat/line`, which a view
   * waits for. Any other line without audio plays with captions at
   * once. Only a live session's server says it; a finished story,
   * shared, published or exported, has no voice on its way.
   */
  readonly speaking?: readonly string[];
  /**
   * How many live messages the server had sent when it read this state,
   * which holds what they told (NumberedMessage). Only a local server
   * numbers its messages.
   */
  readonly seq?: number;
  /**
   * The viewer build the server has now. A view of another build that
   * meets a turn it can't draw says so (viewer.ts); a difference alone
   * says nothing. Views made before this read "build", which servers no
   * longer send, so they never warn.
   */
  readonly viewerBuild?: string;
  /**
   * False when the server cannot make the story's video, as the hosted
   * service cannot yet; the download menu then offers the page alone.
   */
  readonly video?: boolean;
  /** The story's name and what it explains, when the session has named them. */
  readonly title?: string;
  readonly description?: string;
  /**
   * The moment that stands for a story played whole, until it is
   * played: a beat, and "start", "end" or a word of its narration.
   */
  readonly poster?: { readonly beat: string; readonly at: string };
  /** When each beat last started and finished playing in any view. */
  readonly playback?: Readonly<
    Record<string, { readonly played?: string; readonly ended?: string }>
  >;
  /**
   * Where the user was and what they last asked for, Play or Pause, as
   * a view of the session last said: a view opening starts there.
   */
  readonly transport?: {
    readonly beat: string;
    readonly t: number;
    readonly end: boolean;
    readonly intent: "play" | "pause";
    readonly view: string;
    readonly at: string;
  };
  /** Captions and sound as the person last set them in any view. */
  readonly prefs?: { readonly captionsOn: boolean; readonly muted: boolean };
  /**
   * The replies that showed the scene in the conversation, in order:
   * the index the reply's first new beat took, and when its view last
   * appeared. Given only to views in the conversation.
   */
  readonly replies?: readonly {
    readonly first: number;
    readonly opened?: string;
  }[];
  /**
   * The story's narration, as its owner's player shows it: the lines
   * with none and why, a request to narrate it under way, and the
   * owner's minutes where the server meters them. Given only to the
   * owner's own views (the site's page of their story, Claude's, and a
   * local server's window), never to a visitor.
   */
  readonly voice?: ViewerVoice;
}

/** A picture's own bytes, and the type its source gives them. */
export interface Picture {
  readonly bytes: ArrayBuffer;
  readonly type: string;
}

export interface Source {
  state(): Promise<SessionState>;
  /** A narration asset's bytes. */
  audio(key: string): Promise<ArrayBuffer>;
  /**
   * A picture asset as this document's own elements may draw it: a
   * blob: URL made here from its bytes (pictures.ts), a data: URL, or,
   * in the local browser window, which loads from its own server, the
   * server's address. Never an address a sandboxed frame must load.
   */
  image(key: string): Promise<string>;
  /** A picture asset's bytes, handed over as narration's are. */
  picture(key: string): Promise<Picture>;
  /**
   * Live messages; `onOpen` runs on every (re)connection, to catch up,
   * and `onLost` when the connection is lost: the socket closing, or a
   * look for changes failing. Until it is back, the view hears nothing
   * of what the server does, so it waits on nothing the server would
   * tell it, such as a voice on its way.
   */
  listen(
    onMessage: (m: ViewerMessage) => void,
    onOpen: () => void,
    onLost?: () => void,
  ): void;
  send(event: Omit<ViewerEvent, "at">): void;
  /**
   * The owner asks to narrate the story's lines that have none, which
   * spends their minutes: answers the story's narration once the server
   * has taken the request, or null where it said none. Only a source of
   * the owner's own story has it.
   */
  narrate?(): Promise<ViewerVoice | null>;
  /** Diagnostics for whoever runs the server. */
  report(message: string): void;
  /**
   * Whether the viewer expects something to arrive soon, as the next
   * turn of a reply still under way: a source that has to look for
   * changes looks often while it does, for a while. A source that is
   * told of changes has nothing to do.
   */
  expect?(on: boolean): void;
}
