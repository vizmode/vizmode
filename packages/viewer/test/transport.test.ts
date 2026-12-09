import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  Effect,
  Head,
  Opening,
  Transport,
  TransportEvent,
} from "../src/transport.ts";
import {
  START,
  endOf,
  face,
  next,
  opening,
  prompt,
  step,
} from "../src/transport.ts";

/** A view's play state, waiting at the end of its one turn unless told otherwise. */
function state(over: Partial<Transport> = {}): Transport {
  return {
    phase: "waiting",
    intent: "play",
    head: endOf(0),
    first: 0,
    last: 0,
    open: true,
    focused: true,
    sound: true,
    above: false,
    held: false,
    before: null,
    ...over,
  };
}

const at = (turn: number, t: number): Head => ({ turn, t, end: false });

/** Runs events in order from `s`, and returns where it ends and every effect on the way. */
function run(
  s: Transport,
  ...events: TransportEvent[]
): { s: Transport; effects: Effect[] } {
  const effects: Effect[] = [];
  for (const e of events) {
    const [t, out] = step(s, e);
    s = t;
    effects.push(...out);
  }
  return { s, effects };
}

const plays = (effects: readonly Effect[]) =>
  effects.filter((e) => e.do === "play");

void suite("transport: the play button's face", () => {
  void test("says what pressing it does: Pause while playing, Replay only when finished, else Play", () => {
    assert.equal(face(state({ phase: "playing" })), "pause");
    assert.equal(face(state({ phase: "finished", open: false })), "replay");
    for (const phase of ["paused", "waiting", "blocked", "behind"] as const) {
      assert.equal(face(state({ phase })), "play", phase);
    }
    assert.equal(
      face(state({ phase: "scrubbing", before: "playing" })),
      "pause",
    );
    assert.equal(
      face(state({ phase: "scrubbing", before: "waiting" })),
      "play",
    );
  });

  void test("waiting at the end of what arrived, with more to come, says Play, never Replay", () => {
    const { s } = run(state({ phase: "playing", head: at(0, 0) }), {
      type: "end",
      turn: 0,
      away: false,
    });
    assert.equal(s.phase, "waiting");
    assert.equal(face(s), "play");
  });

  void test("a Play shows over the scene only when a play waits for the user", () => {
    assert.equal(prompt(state({ phase: "blocked" })), "sound");
    assert.equal(prompt(state({ phase: "behind" })), "above");
    assert.equal(prompt(state({ phase: "paused", held: true })), "play");
    assert.equal(prompt(state({ phase: "paused" })), null);
    assert.equal(prompt(state({ phase: "playing" })), null);
    assert.equal(prompt(state()), null);
  });
});

void suite("transport: what the user asks for", () => {
  void test("Pause while playing pauses where it is, and is the user's intent", () => {
    const [s, effects] = step(state({ phase: "playing", head: at(0, 0) }), {
      type: "press",
      head: at(0, 2),
    });
    assert.equal(s.phase, "paused");
    assert.equal(s.intent, "pause");
    assert.deepEqual(s.head, at(0, 2));
    assert.deepEqual(effects, [{ do: "pause", user: true }, { do: "share" }]);
  });

  void test("Play from a pause goes on from the same moment, never from the start", () => {
    const [s, effects] = step(
      state({ phase: "paused", intent: "pause", head: at(0, 2), last: 1 }),
      { type: "press", head: at(0, 2) },
    );
    assert.equal(s.phase, "playing");
    assert.equal(s.intent, "play");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(0, 2), to: 1 }]);
  });

  void test("Play from the waiting point goes on into the turn that arrived, never restarting", () => {
    const { s, effects } = run(
      state({ intent: "pause" }),
      { type: "arrive", last: 1 },
      { type: "press", head: endOf(0) },
    );
    assert.equal(s.phase, "playing");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(1, 0), to: 1 }]);
  });

  void test("Play with nothing yet to play says the next turn should play, and still says Play", () => {
    const [s, effects] = step(state({ intent: "pause" }), {
      type: "press",
      head: endOf(0),
    });
    assert.equal(s.phase, "waiting");
    assert.equal(s.intent, "play");
    assert.equal(face(s), "play");
    assert.deepEqual(effects, [{ do: "share" }]);
    // So the next turn plays when it comes.
    const [t, more] = step(s, { type: "arrive", last: 1 });
    assert.equal(t.phase, "playing");
    assert.deepEqual(plays(more), [{ do: "play", head: at(1, 0), to: 1 }]);
  });

  void test("Replay restarts only the finished story, from the view's first turn", () => {
    const [s, effects] = step(
      state({
        phase: "finished",
        open: false,
        first: 2,
        last: 3,
        head: endOf(3),
      }),
      { type: "press", head: endOf(3) },
    );
    assert.equal(s.phase, "playing");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(2, 0), to: 3 }]);
  });

  void test("the Play over the scene plays on and never pauses", () => {
    const blocked = state({ phase: "blocked", head: endOf(0), last: 1 });
    const [s, effects] = step(blocked, { type: "start", head: at(1, 0) });
    assert.equal(s.phase, "playing");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(1, 0), to: 1 }]);
    const playing = state({ phase: "playing", head: at(0, 1) });
    assert.deepEqual(step(playing, { type: "start", head: at(0, 1) }), [
      playing,
      [],
    ]);
  });

  void test("Play now skips the wait for the view above", () => {
    const [s, effects] = step(
      state({ phase: "behind", above: true, last: 1 }),
      { type: "start", head: at(1, 0) },
    );
    assert.equal(s.phase, "playing");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(1, 0), to: 1 }]);
  });

  void test("a chapter plays from its start, whatever the state", () => {
    const [s, effects] = step(
      state({ phase: "paused", intent: "pause", head: at(3, 1), last: 4 }),
      { type: "chapter", turn: 1 },
    );
    assert.equal(s.phase, "playing");
    assert.equal(s.intent, "play");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(1, 0), to: 4 }]);
  });
});

void suite("transport: a scrub", () => {
  void test("never changes the intent, and plays on where it lets go if it was playing", () => {
    const { s } = run(
      state({ phase: "playing", head: at(1, 0), last: 2 }),
      { type: "scrub" },
      { type: "scrubbed", head: at(0, 1) },
    );
    assert.equal(s.phase, "playing");
    assert.equal(s.intent, "play");
    assert.deepEqual(s.head, at(0, 1));
  });

  void test("at rest, rests where it lets go: paused with more ahead, else at the end", () => {
    const paused = run(
      state({ intent: "pause", last: 2, head: endOf(2) }),
      { type: "scrub" },
      { type: "scrubbed", head: at(1, 1) },
    ).s;
    assert.equal(paused.phase, "paused");
    assert.equal(paused.intent, "pause");
    const end = run(
      state({ phase: "paused", last: 2, head: at(0, 1) }),
      { type: "scrub" },
      { type: "scrubbed", head: endOf(2) },
    ).s;
    assert.equal(end.phase, "waiting");
    assert.equal(end.intent, "play");
    const closed = run(
      state({ phase: "paused", last: 2, head: at(0, 1), open: false }),
      { type: "scrub" },
      { type: "scrubbed", head: endOf(2) },
    ).s;
    assert.equal(closed.phase, "finished");
  });

  void test("playing, let go at the very end rests there: finished, or waiting while more may come, never playing on at nothing", () => {
    // End on the scrubber of a playing story: playback rests at the last
    // turn's end (playback.ts's seek), and nothing is left to play.
    const finished = run(
      state({ phase: "playing", head: at(1, 1), last: 2, open: false }),
      { type: "scrub" },
      { type: "scrubbed", head: endOf(2) },
    ).s;
    assert.equal(finished.phase, "finished");
    assert.equal(face(finished), "replay");
    assert.equal(finished.intent, "play");
    const waiting = run(
      state({ phase: "playing", head: at(1, 1), last: 2 }),
      { type: "scrub" },
      { type: "scrubbed", head: endOf(2) },
    ).s;
    assert.equal(waiting.phase, "waiting");
    // From there, a step back plays on only once pressed: a scrub keeps
    // the phase it began in.
    const back = run(
      finished,
      { type: "scrub" },
      { type: "scrubbed", head: at(2, 3) },
    ).s;
    assert.equal(back.phase, "paused");
  });

  void test("the button keeps its face while dragging, and a press does nothing", () => {
    const s = run(state({ phase: "playing", head: at(0, 1) }), {
      type: "scrub",
    }).s;
    assert.equal(face(s), "pause");
    assert.deepEqual(step(s, { type: "press", head: at(0, 1) }), [s, []]);
  });
});

void suite("transport: turns arriving and changing", () => {
  void test("a turn arriving while one plays extends the run", () => {
    const [s, effects] = step(state({ phase: "playing", head: at(0, 1) }), {
      type: "arrive",
      last: 1,
    });
    assert.equal(s.phase, "playing");
    assert.deepEqual(effects, [{ do: "extend", to: 1 }]);
  });

  void test("a turn arriving at the waiting point plays on if the user wants it and is here", () => {
    const [s, effects] = step(state(), { type: "arrive", last: 1 });
    assert.equal(s.phase, "playing");
    assert.deepEqual(effects, [{ do: "play", head: at(1, 0), to: 1 }]);
  });

  void test("otherwise it stays paused at the turn before it, and Play goes on into it", () => {
    const [s, effects] = step(state({ intent: "pause" }), {
      type: "arrive",
      last: 1,
    });
    assert.equal(s.phase, "paused");
    assert.ok(s.held);
    assert.deepEqual(s.head, endOf(0), "the playhead did not move");
    assert.deepEqual(effects, []);
    assert.equal(face(s), "play");
  });

  void test("a turn arriving while paused joins what Play goes on into", () => {
    const { s, effects } = run(
      state({ phase: "paused", intent: "pause", head: at(0, 1) }),
      { type: "arrive", last: 1 },
      { type: "press", head: at(0, 1) },
    );
    assert.equal(s.phase, "playing");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(0, 1), to: 1 }]);
  });

  void test("a turn arriving while sound waits for a click joins the play that click starts", () => {
    // The first report: b1 waits for the click, b2 arrives, the click
    // plays b1 and then b2, not b1 alone.
    const { s, effects } = run(
      state({ head: START, last: -1, sound: false }),
      { type: "arrive", last: 0 },
      { type: "arrive", last: 1 },
      { type: "start", head: at(0, 0) },
    );
    assert.equal(s.phase, "playing");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(0, 0), to: 1 }]);
  });

  void test("a turn arriving with sound locked rests where it will begin, asking for the click", () => {
    const [s, effects] = step(state({ sound: false }), {
      type: "arrive",
      last: 1,
    });
    assert.equal(s.phase, "blocked");
    assert.equal(prompt(s), "sound");
    assert.deepEqual(effects, [{ do: "rest", head: at(1, 0) }]);
  });

  void test("a turn arriving while the view above plays waits for it", () => {
    const [s, effects] = step(state({ above: true }), {
      type: "arrive",
      last: 1,
    });
    assert.equal(s.phase, "behind");
    assert.deepEqual(effects, [{ do: "rest", head: at(1, 0) }]);
    const [t, more] = step(s, { type: "above", holding: false });
    assert.equal(t.phase, "playing");
    assert.deepEqual(more, [{ do: "play", head: at(1, 0), to: 1 }]);
  });

  void test("a turn replaced changes nothing of the play state", () => {
    for (const s of [
      state({ phase: "playing", head: at(0, 1) }),
      state({ phase: "paused", head: at(0, 1) }),
      state(),
    ]) {
      assert.deepEqual(step(s, { type: "replace" }), [s, []]);
    }
  });

  void test("a turn taken back from under a pause leaves it resting at the end", () => {
    const [s] = step(
      state({ phase: "paused", intent: "pause", head: at(1, 1), last: 1 }),
      { type: "remove", last: 0, head: endOf(0) },
    );
    assert.equal(s.phase, "waiting");
    assert.equal(s.last, 0);
  });

  void test("the turn playing taken back rests at the end of the turn before, waiting", () => {
    const [s, effects] = step(
      state({ phase: "playing", head: at(1, 0), last: 1 }),
      { type: "remove", last: 0, head: endOf(0) },
    );
    assert.equal(s.phase, "waiting");
    assert.equal(face(s), "play");
    assert.deepEqual(effects, []);
    // A run on a turn still there plays on.
    const [t] = step(state({ phase: "playing", head: at(0, 1), last: 1 }), {
      type: "remove",
      last: 0,
      head: at(0, 1.2),
    });
    assert.equal(t.phase, "playing");
  });

  void test("the reply ending finishes a view waiting at its end, and only that", () => {
    assert.equal(step(state(), { type: "close" })[0].phase, "finished");
    const playing = step(state({ phase: "playing", head: at(0, 0) }), {
      type: "close",
    })[0];
    assert.equal(playing.phase, "playing");
    assert.equal(playing.open, false);
    // Played to its end now, it is finished: Replay.
    const [s] = step(playing, { type: "end", turn: 0, away: false });
    assert.equal(s.phase, "finished");
    assert.equal(face(s), "replay");
  });
});

void suite("transport: waiting a while at the end of what arrived", () => {
  // A reply's view learns it is over only when the next reply begins,
  // or never if its looks are refused: the end of a conversation's last
  // reply waits for good. There, Play did nothing and Replay never came.
  void test("says Replay once it has waited a while, and replays from the view's first turn", () => {
    const waiting = state({ first: 1, last: 2, head: endOf(2) });
    assert.equal(face(waiting), "play");
    const [idle] = step(waiting, { type: "idle" });
    assert.equal(face(idle), "replay");
    const [s, effects] = step(idle, { type: "press", head: endOf(2) });
    assert.equal(s.phase, "playing");
    assert.equal(s.intent, "play");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(1, 0), to: 2 }]);
  });

  void test("a turn arriving after the wait plays as before, and the wait starts again", () => {
    const [idle] = step(state({ intent: "pause", last: 0 }), { type: "idle" });
    const [s] = step(idle, { type: "arrive", last: 1 });
    assert.equal(s.idle, false);
    assert.equal(face(s), "play");
  });

  void test("a view waiting for its first turn never says Replay", () => {
    const [idle] = step(state({ first: 3, last: 2, head: endOf(2) }), {
      type: "idle",
    });
    assert.equal(face(idle), "play");
  });

  void test("idle means nothing while it plays or is paused", () => {
    const [s] = step(state({ phase: "playing", head: at(0, 0) }), {
      type: "idle",
    });
    assert.equal(face(s), "pause");
    assert.notEqual(s.idle, true);
  });
});

void suite("transport: the end of what arrived", () => {
  void test("is an implicit pause: waiting, the intent still to play", () => {
    const [s, effects] = step(state({ phase: "playing", head: at(0, 0) }), {
      type: "end",
      turn: 0,
      away: false,
    });
    assert.equal(s.phase, "waiting");
    assert.equal(s.intent, "play");
    assert.deepEqual(s.head, endOf(0));
    assert.deepEqual(effects, [{ do: "share" }]);
  });

  void test("reached while the user was away, it is the user's pause", () => {
    for (const s of [
      step(state({ phase: "playing", head: at(0, 0) }), {
        type: "end",
        turn: 0,
        away: true,
      })[0],
      step(state({ phase: "playing", head: at(0, 0), focused: false }), {
        type: "end",
        turn: 0,
        away: false,
      })[0],
    ]) {
      assert.equal(s.phase, "waiting");
      assert.equal(s.intent, "pause");
    }
  });

  void test("with a turn after it, plays on into it", () => {
    const [s, effects] = step(
      state({ phase: "playing", head: at(0, 0), last: 1 }),
      { type: "end", turn: 0, away: false },
    );
    assert.equal(s.phase, "playing");
    assert.deepEqual(effects, [{ do: "play", head: at(1, 0), to: 1 }]);
  });
});

void suite("transport: focus", () => {
  void test("leaving while playing does not pause", () => {
    const { s, effects } = run(
      state({ phase: "playing", head: at(0, 1), last: 1 }),
      { type: "blur" },
      { type: "focus" },
    );
    assert.equal(s.phase, "playing");
    assert.equal(s.intent, "play");
    assert.deepEqual(effects, []);
    // And the next turn still follows on.
    assert.deepEqual(step(s, { type: "arrive", last: 2 })[1], [
      { do: "extend", to: 2 },
    ]);
  });

  void test("leaving at the waiting point makes the pause the user's, even back before the next turn", () => {
    const { s, effects } = run(
      state(),
      { type: "blur" },
      { type: "focus" },
      { type: "arrive", last: 1 },
    );
    assert.equal(s.intent, "pause");
    assert.equal(s.phase, "paused");
    assert.ok(s.held);
    assert.deepEqual(effects, [{ do: "share" }]);
  });

  void test("leaving while paused or blocked changes nothing but focus", () => {
    for (const phase of ["paused", "blocked", "behind"] as const) {
      const s = state({ phase, head: at(0, 1) });
      const [t, effects] = step(s, { type: "blur" });
      assert.deepEqual(t, { ...s, focused: false });
      assert.deepEqual(effects, []);
    }
  });
});

void suite("transport: sound", () => {
  void test("lost while playing, the play pauses for the click, and the click goes on from there", () => {
    const { s, effects } = run(state({ phase: "playing", head: at(0, 0) }), {
      type: "lock",
      head: at(0, 1.5),
    });
    assert.equal(s.phase, "blocked");
    assert.equal(s.intent, "play", "not the user's pause");
    assert.deepEqual(effects, [{ do: "pause", user: false }]);
    const [t, more] = step(s, { type: "unlock" });
    assert.equal(t.phase, "playing");
    assert.deepEqual(more, [{ do: "play", head: at(0, 1.5), to: 0 }]);
  });

  void test("unlocked at any other time, it only says so", () => {
    const s = state({ phase: "paused", sound: false, head: at(0, 1) });
    assert.deepEqual(step(s, { type: "unlock" }), [{ ...s, sound: true }, []]);
  });
});

void suite("transport: another view's word", () => {
  void test("takes the intent and never moves the playhead", () => {
    const s = state({ phase: "paused", head: at(0, 1) });
    const [t, effects] = step(s, { type: "inherit", intent: "pause" });
    assert.deepEqual(t, { ...s, intent: "pause" });
    assert.deepEqual(effects, []);
  });

  void test("a pause the user made in another view holds this view's next turn", () => {
    const { s, effects } = run(
      state(),
      { type: "inherit", intent: "pause" },
      { type: "arrive", last: 1 },
    );
    assert.equal(s.phase, "paused");
    assert.deepEqual(plays(effects), []);
  });
});

/** A view opening with these, over defaults: its own turns 3 and 4 of 5. */
function open(over: Partial<Opening> = {}) {
  return opening({
    first: 3,
    last: 4,
    open: true,
    played: 2,
    focused: true,
    sound: true,
    above: false,
    ...over,
  });
}

void suite("transport: a view opening", () => {
  void test("after the story the user heard, plays its own turns from its first", () => {
    const [s, effects] = open({
      shared: { head: endOf(2), intent: "play" },
    });
    assert.equal(s.phase, "playing");
    assert.deepEqual(effects, [
      { do: "rest", head: endOf(2) },
      { do: "play", head: at(3, 0), to: 4 },
    ]);
  });

  void test("before its turns, waits for them where the user was, and plays them as they come", () => {
    const [s, effects] = open({
      last: 2,
      shared: { head: endOf(2), intent: "play" },
    });
    assert.equal(s.phase, "waiting");
    assert.deepEqual(effects, [{ do: "rest", head: endOf(2) }]);
    const [t, more] = step(s, { type: "arrive", last: 3 });
    assert.equal(t.phase, "playing");
    assert.deepEqual(more, [{ do: "play", head: at(3, 0), to: 3 }]);
  });

  void test("where the user paused, paused there: Play goes on from that moment", () => {
    const [s, effects] = open({
      shared: { head: at(1, 2.5), intent: "pause" },
    });
    assert.equal(s.phase, "paused");
    assert.deepEqual(effects, [{ do: "rest", head: at(1, 2.5) }]);
    const [, more] = step(s, { type: "press", head: at(1, 2.5) });
    assert.deepEqual(plays(more), [{ do: "play", head: at(1, 2.5), to: 4 }]);
  });

  void test("where the user paused at the end, its turns wait for Play", () => {
    const [s, effects] = open({
      shared: { head: endOf(2), intent: "pause" },
    });
    assert.equal(s.phase, "paused");
    assert.ok(s.held);
    assert.equal(prompt(s), "play");
    assert.deepEqual(effects, [{ do: "rest", head: endOf(2) }]);
  });

  void test("while the user still plays a view above, from its own start, after that view", () => {
    const [s, effects] = open({
      shared: { head: at(1, 0), intent: "play" },
      above: true,
    });
    assert.equal(s.phase, "behind");
    assert.deepEqual(s.head, endOf(2));
    assert.deepEqual(effects, [
      { do: "rest", head: endOf(2) },
      { do: "rest", head: at(3, 0) },
    ]);
  });

  void test("with no word from another view, after the last turn any view played", () => {
    const [s, effects] = open({ played: 3 });
    assert.deepEqual(plays(effects), [{ do: "play", head: at(4, 0), to: 4 }]);
    assert.equal(s.phase, "playing");
  });

  void test("all of whose turns have played rests at their end, and plays nothing", () => {
    const [s, effects] = open({ played: 4, open: false });
    assert.equal(s.phase, "finished");
    assert.deepEqual(effects, [{ do: "rest", head: endOf(4) }]);
  });

  void test("an older view, the user's place past its turns, rests at its end", () => {
    const [s, effects] = open({
      open: false,
      shared: { head: at(7, 1), intent: "pause" },
    });
    assert.equal(s.phase, "finished");
    assert.deepEqual(effects, [{ do: "rest", head: endOf(4) }]);
  });

  void test("where sound cannot start, its first turn waits for the click", () => {
    const [s, effects] = open({
      sound: false,
      shared: { head: endOf(2), intent: "play" },
    });
    assert.equal(s.phase, "blocked");
    assert.deepEqual(plays(effects), []);
  });

  void test("a story played whole rests at its start until played, and replays once finished", () => {
    const [s] = opening({
      first: 0,
      last: 1,
      open: false,
      played: -1,
      focused: true,
      sound: true,
      above: false,
      whole: true,
    });
    assert.equal(s.phase, "paused");
    assert.equal(face(s), "play");
    const { s: t, effects } = run(
      s,
      { type: "press", head: START },
      { type: "end", turn: 1, away: false },
    );
    assert.deepEqual(plays(effects), [{ do: "play", head: at(0, 0), to: 1 }]);
    assert.equal(t.phase, "finished");
    assert.equal(face(t), "replay");
  });

  void test("one turn of a finished story rests at its own start, shows Play, and replays only at its end", () => {
    // The home page's second reply: b2 of three, which no one has heard.
    const [s, effects] = opening({
      first: 1,
      last: 1,
      open: false,
      played: -1,
      focused: true,
      sound: true,
      above: false,
      whole: true,
    });
    assert.equal(s.phase, "paused");
    assert.equal(face(s), "play");
    assert.deepEqual(effects, [{ do: "rest", head: endOf(0) }]);
    const { s: t, effects: played } = run(
      s,
      { type: "press", head: at(1, 0) },
      { type: "end", turn: 1, away: false },
    );
    assert.deepEqual(plays(played), [{ do: "play", head: at(1, 0), to: 1 }]);
    assert.equal(t.phase, "finished");
    assert.equal(face(t), "replay");
    const [again] = step(t, { type: "press", head: endOf(1) });
    assert.equal(again.phase, "playing");
    assert.deepEqual(again.head, at(1, 0));
  });
});

void suite("transport: the user's three reported sequences", () => {
  void test("b2 already there when b1 ends plays on, instead of stopping at b1", () => {
    const { s, effects } = run(
      state({ head: START, last: -1 }),
      { type: "arrive", last: 0 },
      { type: "arrive", last: 1 },
      { type: "end", turn: 1, away: false },
    );
    assert.deepEqual(
      effects.filter((e) => e.do !== "share"),
      [
        { do: "play", head: at(0, 0), to: 0 },
        { do: "extend", to: 1 },
      ],
    );
    assert.equal(face(s), "play", "Play, not Replay: the reply may add more");
  });

  void test("a follow-up's view continues when its turn arrives", () => {
    const [s] = open({ last: 2, shared: { head: endOf(2), intent: "play" } });
    const [t, effects] = step(s, { type: "arrive", last: 3 });
    assert.equal(t.phase, "playing");
    assert.deepEqual(effects, [{ do: "play", head: at(3, 0), to: 3 }]);
  });

  void test("Play after the end, once a new turn has come, plays it rather than restarting", () => {
    const { s, effects } = run(
      state({ phase: "playing", head: at(0, 0) }),
      { type: "end", turn: 0, away: true },
      { type: "arrive", last: 1 },
      { type: "press", head: endOf(0) },
    );
    assert.equal(s.phase, "playing");
    assert.deepEqual(plays(effects), [{ do: "play", head: at(1, 0), to: 1 }]);
  });
});

/** A seeded generator, so a failing sequence can be run again. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A head as one moment of the story: a turn's end is the next one's start. */
function moment(h: Head): readonly [number, number] {
  const n = next(h);
  return [n.turn, n.t];
}

function before(a: Head, b: Head): boolean {
  const [x, y] = [moment(a), moment(b)];
  return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
}

void suite("transport: the user never loses their place", () => {
  void test("no sequence of events the user did not ask for moves the playhead back, or past what is unplayed", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const r = random(seed);
      const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
      const turns = Math.floor(r() * 4);
      let [s, effects] = opening({
        first: turns,
        last: turns + Math.floor(r() * 2) - 1,
        open: r() < 0.8,
        played: turns - 1,
        focused: r() < 0.8,
        sound: r() < 0.7,
        above: r() < 0.3,
        ...(r() < 0.5
          ? {}
          : {
              shared: {
                head:
                  r() < 0.5
                    ? endOf(Math.floor(r() * (turns + 1)) - 1)
                    : at(Math.floor(r() * (turns + 1)), r() * 3),
                intent: pick(["play", "pause"] as const),
              },
            }),
      });
      const trail: string[] = [];
      for (let i = 0; i < 40; i++) {
        const events: TransportEvent[] = [
          { type: "arrive", last: s.last + 1 + Math.floor(r() * 2) },
          { type: "replace" },
          { type: "blur" },
          { type: "focus" },
          { type: "unlock" },
          { type: "lock", head: s.head },
          { type: "above", holding: r() < 0.5 },
          { type: "inherit", intent: pick(["play", "pause"] as const) },
          ...(s.open ? [{ type: "close" } as const] : []),
          // A run ends at the end of the last turn it was given, having
          // played what lay between.
          ...(s.phase === "playing"
            ? [{ type: "end", turn: s.last, away: r() < 0.3 } as const]
            : []),
        ];
        const e = pick(events);
        trail.push(e.type);
        const was = s;
        [s, effects] = step(s, e);
        const where = `seed ${seed}: ${trail.join(", ")}`;
        if (e.type === "end") {
          // Forward over what the run played, and no further.
          assert.ok(!before(s.head, was.head), where);
          assert.deepEqual(moment(s.head), [e.turn + 1, 0], where);
        } else {
          assert.deepEqual(moment(s.head), moment(was.head), where);
        }
        for (const effect of effects) {
          if (effect.do === "play" || effect.do === "rest") {
            // Every play and rest is at the playhead: never behind it,
            // never past anything unplayed.
            assert.deepEqual(moment(effect.head), moment(s.head), where);
          }
        }
      }
    }
  });
});
