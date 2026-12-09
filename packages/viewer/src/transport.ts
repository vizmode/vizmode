/**
 * The player's play state, as one machine: what each event does, and
 * what the play button says, decided here and nowhere else. The viewer
 * feeds it events and carries out the effects it returns on the
 * playback; the chrome draws its face. Kept free of the DOM and of
 * playback, so every transition is tested on its own (transport.test.ts).
 *
 * Two facts carry the user's will. Their intent is the last thing they
 * asked for, Play or Pause: by the play button, Space, a click on the
 * scene, the Play over the scene, or a chapter. Their place is the
 * head: where in the story they are. Nothing the user did not ask for
 * moves the head backward, or forward past anything unplayed: a turn
 * arriving, a turn replaced, a reply ending, a view opening, focus,
 * sound starting. Only a scrub, a chapter, and Replay (at the finished
 * end, or at a reply's end after 10 s idle) move it. The user never
 * loses their place.
 *
 * The states:
 *
 * - playing: a run is under way, or about to be (its voice loading).
 * - paused: the user paused, or a turn arrived that the user's intent
 *   did not let play by itself (then `held`, and a Play shows over the
 *   scene). Play continues from the head.
 * - waiting: at the end of what has arrived, which a reply may still
 *   extend. This pause is implicit, not the user's: a turn arriving
 *   plays on from it if the user's intent is to play and the page kept
 *   its focus. Play continues into the next turn when there is one, and
 *   otherwise says the user wants the next to play. Once it has waited
 *   10 s (`idle`, which the viewer says after its IDLE_MS) with turns
 *   behind it, the button says Replay and replays them from the view's
 *   first turn, as at the finished end: a reply's view
 *   learns it is over only when the next reply begins, so the end of a
 *   conversation's last reply waits for good, and a Play there that did
 *   nothing left no way to watch it again. The intent stays Play, so a
 *   turn that comes while the person watches plays on after them.
 * - finished: at the end, and nothing more can come. The button replays,
 *   from the view's first turn, as it does once a waiting view is idle.
 * - blocked: a play this machine started cannot sound until a gesture
 *   (the browser's rule); a Play shows over the scene, resting where it
 *   will begin.
 * - behind: a play waits for the view above, which plays first, so the
 *   conversation's views play as one narration; "Play now" skips that.
 * - scrubbing: the user is dragging the timeline. A scrub never changes
 *   the intent; it ends where it lets go, playing on if it was playing
 *   and anything is left to play. Let go at the very end (End on the
 *   scrubber), it rests there, finished or waiting, as playback does.
 *
 * Losing focus ("blur": the viewer sends it when the page is hidden, as
 * by another tab) while playing does not pause. Losing it at an
 * implicit pause point, or reaching one while
 * it is lost, turns the implicit pause into the user's: their intent
 * becomes Pause, and the next turn waits for Play, even if they came
 * back before it arrived. Views share the intent and the head through
 * the server (`share`), so a new view of the conversation opens where
 * the user was, wanting what they wanted.
 */

export type Phase =
  | "playing"
  | "paused"
  | "waiting"
  | "finished"
  | "blocked"
  | "behind"
  | "scrubbing";

/** What the user last asked for. */
export type Intent = "play" | "pause";

/**
 * A place in the story: `t` seconds into turn `turn`, or, with `end`,
 * the end of that turn. The end of turn -1 is the start of the story.
 */
export interface Head {
  readonly turn: number;
  readonly t: number;
  readonly end: boolean;
}

export interface Transport {
  readonly phase: Phase;
  readonly intent: Intent;
  readonly head: Head;
  /** The view's turns, first to last as far as they have arrived. */
  readonly first: number;
  readonly last: number;
  /** Whether more turns may still come: the reply is open, or the session followed. */
  readonly open: boolean;
  /** Whether the page has the user's attention, as far as the viewer can tell. */
  readonly focused: boolean;
  /** Whether sound can start without a gesture (or is not wanted: muted). */
  readonly sound: boolean;
  /** Whether the view above still plays first, before this view's first play. */
  readonly above: boolean;
  /** Paused on a turn that arrived and was not let play: a Play shows over the scene. */
  readonly held: boolean;
  /** While scrubbing, the state it began in. */
  readonly before: Phase | null;
  /** Waiting long enough that more seems not to be coming (`idle`): Replay. */
  readonly idle?: boolean;
}

export type TransportEvent =
  /** The play button, Space, or a click on the scene: what the face says. */
  | { readonly type: "press"; readonly head: Head }
  /** The Play over the scene: plays (or replays, finished), never pauses. */
  | { readonly type: "start"; readonly head: Head }
  /** A chapter picked: plays from its start. */
  | { readonly type: "chapter"; readonly turn: number }
  | { readonly type: "scrub" }
  | { readonly type: "scrubbed"; readonly head: Head }
  /** The view's turns now run through `last`. */
  | { readonly type: "arrive"; readonly last: number }
  /** A turn was replaced: the picture changes, the head stays. */
  | { readonly type: "replace" }
  /** The last turn was taken back: the view's turns run through `last`, the head is where the playback put it. */
  | { readonly type: "remove"; readonly last: number; readonly head: Head }
  /** The reply is over: no more turns can come. */
  | { readonly type: "close" }
  | { readonly type: "blur" }
  | { readonly type: "focus" }
  | { readonly type: "unlock" }
  /** Sound was lost, or a play found it could not start: at `head`. */
  | { readonly type: "lock"; readonly head: Head }
  /** Whether the view above still plays first. */
  | { readonly type: "above"; readonly holding: boolean }
  /** A run came to rest at the end of `turn`; `away` if the page lacked focus then. */
  | { readonly type: "end"; readonly turn: number; readonly away: boolean }
  /** Another view's word of the user's intent. */
  | { readonly type: "inherit"; readonly intent: Intent }
  /** The view has waited a while at the end of what it has. */
  | { readonly type: "idle" };

export type Effect =
  /** Play from `head` through turn `to`. */
  | { readonly do: "play"; readonly head: Head; readonly to: number }
  /** Pause the run, as the user asked (`user`) or because sound was lost. */
  | { readonly do: "pause"; readonly user: boolean }
  /** Let the run (or the play about to start) go on through turn `to`. */
  | { readonly do: "extend"; readonly to: number }
  /** Show `head`, at rest. */
  | { readonly do: "rest"; readonly head: Head }
  /** Tell the other views the intent and where the head is. */
  | { readonly do: "share" };

export type Step = readonly [Transport, readonly Effect[]];

/** What pressing the play button does, which is what it shows. */
export type Face = "play" | "pause" | "replay";

/** What shows over the scene: a Play for sound, Play now for the view above, or Play for a held turn. */
export type Prompt = "sound" | "above" | "play" | null;

/** The start of the story, before its first turn. */
export const START: Head = { turn: -1, t: 0, end: true };

/** The end of a turn. */
export function endOf(turn: number): Head {
  return { turn, t: 0, end: true };
}

/** Where playing from `head` starts: the head, or the next turn's start from a turn's end. */
export function next(head: Head): Head {
  return head.end ? { turn: head.turn + 1, t: 0, end: false } : head;
}

/** Whether there is anything of the view's to play from the head. */
export function ahead(s: Transport): boolean {
  return next(s.head).turn <= s.last;
}

/** How the view rests with nothing ahead: waiting while more may come, else finished. */
function rested(s: Transport): Phase {
  return s.open ? "waiting" : "finished";
}

export function face(s: Transport): Face {
  const phase = s.phase === "scrubbing" ? (s.before ?? "paused") : s.phase;
  return phase === "playing"
    ? "pause"
    : phase === "finished" || (phase === "waiting" && replays(s))
      ? "replay"
      : "play";
}

/**
 * Whether a view waiting at the end of what it has replays it when
 * pressed: once it has waited a while, and has turns to replay (not a
 * reply's view waiting for its first).
 */
function replays(s: Transport): boolean {
  return s.idle === true && s.last >= s.first;
}

export function prompt(s: Transport): Prompt {
  switch (s.phase) {
    case "blocked":
      return "sound";
    case "behind":
      return "above";
    case "paused":
      return s.held ? "play" : null;
    default:
      return null;
  }
}

/**
 * Plays from the head, if there is anything ahead. A play the user asked
 * for goes at once: their gesture lets sound start, and they chose not
 * to wait for the view above. One the machine starts by itself rests
 * where it will begin while sound waits for a gesture, or while the
 * view above plays.
 */
function go(s: Transport, gesture: boolean): Step {
  if (!ahead(s)) {
    return [{ ...s, phase: rested(s), held: false }, []];
  }
  const from = next(s.head);
  if (!gesture && !s.sound) {
    return [
      { ...s, phase: "blocked", held: false },
      [{ do: "rest", head: from }],
    ];
  }
  if (!gesture && s.above) {
    return [
      { ...s, phase: "behind", held: false },
      [{ do: "rest", head: from }],
    ];
  }
  return [
    { ...s, phase: "playing", head: from, held: false, above: false },
    [{ do: "play", head: from, to: s.last }],
  ];
}

/** The user asks to play, from where the head is now. */
function play(s: Transport, head: Head): Step {
  if (s.phase === "finished" || (s.phase === "waiting" && replays(s))) {
    return replay(s);
  }
  const [t, effects] = go({ ...s, intent: "play", head }, true);
  return [t, [...effects, { do: "share" }]];
}

/** From the finished story, its first turn again: the one restart. */
function replay(s: Transport): Step {
  const [t, effects] = go(
    { ...s, intent: "play", head: endOf(s.first - 1) },
    true,
  );
  return [t, [...effects, { do: "share" }]];
}

export function step(s: Transport, e: TransportEvent): Step {
  if (e.type === "idle") {
    return s.phase === "waiting" ? [{ ...s, idle: true }, []] : [s, []];
  }
  const [t, effects] = move(s, e);
  // Idle only while it goes on waiting at the same end.
  return t.idle === true && (t.phase !== "waiting" || t.last !== s.last)
    ? [{ ...t, idle: false }, effects]
    : [t, effects];
}

function move(s: Transport, e: TransportEvent): Step {
  switch (e.type) {
    case "press":
      if (s.phase === "scrubbing") {
        return [s, []];
      }
      if (s.phase === "playing") {
        return [
          { ...s, phase: "paused", intent: "pause", head: e.head },
          [{ do: "pause", user: true }, { do: "share" }],
        ];
      }
      return play(s, e.head);
    case "start":
      return s.phase === "scrubbing" || s.phase === "playing"
        ? [s, []]
        : play(s, e.head);
    case "chapter": {
      const [t, effects] = go(
        { ...s, intent: "play", head: endOf(e.turn - 1) },
        true,
      );
      return [t, [...effects, { do: "share" }]];
    }
    case "scrub":
      return s.phase === "scrubbing"
        ? [s, []]
        : [{ ...s, phase: "scrubbing", before: s.phase }, []];
    case "scrubbed": {
      if (s.phase !== "scrubbing") {
        return [s, []];
      }
      const at = { ...s, head: e.head, before: null, held: false };
      // At the very end nothing is left to play: playback rests there
      // (playback.ts's seek), and so does the view, or it would say it
      // plays while nothing does, and never reach its end.
      const phase: Phase = !ahead(at)
        ? rested(at)
        : s.before === "playing"
          ? "playing"
          : "paused";
      return [{ ...at, phase }, [{ do: "share" }]];
    }
    case "arrive": {
      const t = { ...s, last: Math.max(s.last, e.last) };
      if (t.last === s.last) {
        return [t, []];
      }
      switch (s.phase) {
        case "playing":
          return [t, [{ do: "extend", to: t.last }]];
        case "waiting":
        case "finished":
          if (t.intent === "play") {
            return go(t, false);
          }
          return [{ ...t, phase: "paused", held: true }, []];
        default:
          // Paused, blocked, behind, scrubbing: the turn joins what Play
          // (or the gesture, or the view above ending) goes on into.
          return [t, []];
      }
    }
    case "replace":
      return [s, []];
    case "remove": {
      const t = { ...s, last: e.last, head: e.head };
      // A run plays on through what is left of it; one whose turn was
      // taken from under it rests at the end of the turn before.
      if (s.phase === "scrubbing" || (s.phase === "playing" && !e.head.end)) {
        return [t, []];
      }
      if (ahead(t)) {
        return [
          { ...t, phase: s.phase === "playing" ? "paused" : s.phase },
          [],
        ];
      }
      return [{ ...t, phase: rested(t), held: false }, []];
    }
    case "close": {
      const t = { ...s, open: false };
      return s.phase === "waiting"
        ? [{ ...t, phase: "finished" }, []]
        : [t, []];
    }
    case "blur": {
      const t = { ...s, focused: false };
      // At an implicit pause point, leaving makes the pause the user's.
      if (s.phase === "waiting" && s.intent === "play") {
        return [{ ...t, intent: "pause" }, [{ do: "share" }]];
      }
      return [t, []];
    }
    case "focus":
      return [{ ...s, focused: true }, []];
    case "unlock": {
      const t = { ...s, sound: true };
      return s.phase === "blocked" ? go(t, false) : [t, []];
    }
    case "lock": {
      const t = { ...s, sound: false };
      if (s.phase !== "playing") {
        return [t, []];
      }
      return [
        { ...t, phase: "blocked", head: e.head },
        [{ do: "pause", user: false }],
      ];
    }
    case "above": {
      const t = { ...s, above: e.holding };
      return s.phase === "behind" && !e.holding ? go(t, false) : [t, []];
    }
    case "end": {
      if (s.phase !== "playing") {
        return [s, []];
      }
      const t = { ...s, head: endOf(e.turn) };
      if (ahead(t)) {
        return go(t, false);
      }
      // The end of what has arrived: an implicit pause, made the user's
      // if no one was there to see it reached.
      const away = e.away || !s.focused;
      return [
        {
          ...t,
          phase: rested(t),
          intent: away ? "pause" : t.intent,
          held: false,
        },
        [{ do: "share" }],
      ];
    }
    case "inherit":
      return [{ ...s, intent: e.intent }, []];
    case "idle":
      return [s, []];
  }
}

/** What a view knows as it opens. */
export interface Opening {
  /** Its turns, first to last as they stand (last < first: none yet). */
  readonly first: number;
  readonly last: number;
  readonly open: boolean;
  /** Where the user was in the conversation's other views, and what they wanted. */
  readonly shared?: { readonly head: Head; readonly intent: Intent };
  /**
   * The last turn played, as this view counts it: the last any view has
   * played, though for a reply's view no earlier than the turn before
   * its own, which the views above play. -1 for none.
   */
  readonly played: number;
  readonly focused: boolean;
  readonly sound: boolean;
  readonly above: boolean;
  /** An exported story: it rests at its start until played. */
  readonly whole?: boolean;
}

/**
 * A view as it opens: where the user was, not its own start, unless
 * that is where they were. Where another view said the user was, it
 * opens there, wanting what they wanted: paused where they paused, or
 * at the end of what they had heard. A view whose user is still
 * playing above opens at its own start, which the view above plays on
 * into. With no word from another view, it opens after the last turn
 * any view played. From there, a turn no one has heard plays if the
 * user wants it to.
 */
export function opening(o: Opening): Step {
  const base: Transport = {
    phase: "waiting",
    intent: o.shared?.intent ?? "play",
    head: endOf(o.played),
    first: o.first,
    last: o.last,
    open: o.open,
    focused: o.focused,
    sound: o.sound,
    above: o.above,
    held: false,
    before: null,
  };
  if (o.whole === true) {
    const s: Transport = {
      ...base,
      phase: "paused",
      intent: "pause",
      head: endOf(o.first - 1),
    };
    return [s, [{ do: "rest", head: s.head }]];
  }
  // Word of the user playing, mid-turn, is old as soon as it is said:
  // the view that said it plays on, past it. The views' plays say how
  // far the story has got, and a reply's view begins no earlier than
  // its own start, which the view above plays on into.
  const playing = o.shared?.intent === "play" && !o.shared.head.end;
  const head = clamp(
    o.shared === undefined || playing ? endOf(o.played) : o.shared.head,
    o,
  );
  const s: Transport = { ...base, head };
  const resting: Step = [
    { ...s, phase: ahead(s) ? "paused" : rested(s) },
    [{ do: "rest", head }],
  ];
  if (!ahead(s)) {
    return resting;
  }
  if (s.intent === "pause" || !head.end) {
    // Paused where the user paused; a turn after it that arrived since
    // waits for their Play.
    return [{ ...resting[0], held: head.end }, resting[1]];
  }
  const [t, effects] = go(s, false);
  return [t, [{ do: "rest", head }, ...effects]];
}

/** A head within what the view has: no further than the end of its last turn. */
function clamp(head: Head, o: Opening): Head {
  return head.turn > o.last ? endOf(o.last) : head;
}
