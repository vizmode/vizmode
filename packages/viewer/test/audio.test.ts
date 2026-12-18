import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, suite, test } from "node:test";
import { PRESS_HOLD, releaseOf, voiceOf } from "@vizmode/scene";
import { Narration } from "../src/audio.ts";

/**
 * A stand-in for the browser's AudioContext: its state set by hand, a
 * clock moved by hand, and a record of what it decoded and started.
 */
class FakeContext extends EventTarget {
  static made: FakeContext[] = [];
  state = "suspended";
  currentTime = 0;
  decoded = 0;
  readonly started: { when: number; offset: number }[] = [];
  readonly destination = {};

  constructor() {
    super();
    FakeContext.made.push(this);
  }

  set(state: string): void {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }

  resume(): Promise<void> {
    if (this.state !== "closed") {
      this.set("running");
    }
    return Promise.resolve();
  }

  /** How many times the page suspended it. */
  suspended = 0;

  suspend(): Promise<void> {
    this.suspended++;
    this.set("suspended");
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.set("closed");
    return Promise.resolve();
  }

  decodeAudioData(_bytes: ArrayBuffer): Promise<{ duration: number }> {
    this.decoded++;
    return Promise.resolve({ duration: 2 });
  }

  createBufferSource() {
    const started = this.started;
    const stopped = this.stopped;
    return {
      buffer: null as unknown,
      connect: (to: unknown) => {
        this.wired.push(to);
      },
      start: (when: number, offset = 0) => started.push({ when, offset }),
      stop: (when = 0) => stopped.push(when),
    };
  }

  /** When each source was told to stop, in order. */
  readonly stopped: number[] = [];

  /** What each source started was connected to, in order. */
  readonly wired: unknown[] = [];
  readonly sampleRate = 8000;
  /** Every gain made, in order, with its automation. */
  readonly gains: { readonly gain: FakeParam }[] = [];

  createGain() {
    const node = {
      gain: new FakeParam(),
      /** What it was connected to. */
      to: null as unknown,
      connect: (to: unknown) => {
        node.to = to;
      },
      disconnect: () => undefined,
    };
    this.gains.push(node);
    return node;
  }

  /** The limiter, and what it was connected to. */
  readonly shapers: { to: unknown }[] = [];

  /**
   * As WebKit does, a path to the destination made before the context
   * runs puts it in "interrupted", a moment later.
   */
  createWaveShaper() {
    const node = {
      curve: null as unknown,
      to: null as unknown,
      connect: (to: unknown) => {
        node.to = to;
        if (to === this.destination && this.state !== "running") {
          queueMicrotask(() => this.set("interrupted"));
        }
      },
    };
    this.shapers.push(node);
    return node;
  }

  createBuffer(_channels: number, length: number, rate: number) {
    return {
      duration: length / rate,
      copyToChannel: () => undefined,
    };
  }
}

/** An AudioParam that records what it is told. */
class FakeParam {
  value = 1;
  readonly events: string[] = [];
  cancelScheduledValues(): void {
    this.events.length = 0;
  }
  setValueAtTime(v: number, t: number): void {
    this.events.push(`set ${v.toFixed(2)} at ${t.toFixed(2)}`);
  }
  linearRampToValueAtTime(v: number, t: number): void {
    this.events.push(`ramp ${v.toFixed(2)} at ${t.toFixed(2)}`);
  }
  setTargetAtTime(v: number, t: number): void {
    this.events.push(`fade to ${v.toFixed(2)} at ${t.toFixed(2)}`);
  }
  setValueCurveAtTime(curve: Float32Array, t: number, d: number): void {
    this.events.push(
      `curve ${curve[0]!.toFixed(2)}..${curve.at(-1)!.toFixed(2)} at ${t.toFixed(2)} over ${d.toFixed(2)}`,
    );
  }
}

/** The page's window, which a person can press on and a script can't. */
class FakePage extends EventTarget {
  readonly #clicks: ((e: { isTrusted: boolean }) => void)[] = [];

  override addEventListener(
    ...args: Parameters<EventTarget["addEventListener"]>
  ): void {
    super.addEventListener(...args);
    if (args[0] === "click") {
      this.#clicks.push(args[1] as (e: { isTrusted: boolean }) => void);
    }
  }

  /** A click: the person's own, or one a script made. */
  click(isTrusted = true): void {
    for (const heard of this.#clicks) {
      heard({ isTrusted });
    }
  }
}

const page = new FakePage();
const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
Object.assign(globalThis, {
  AudioContext: FakeContext,
  window: page,
  document: doc,
});

const SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

function as(userAgent: string, extra: object = {}): void {
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent, ...extra },
    configurable: true,
  });
}

/** A narration whose every line's bytes are fetched here, and counted. */
function narration() {
  const fetched: string[] = [];
  const n = new Narration((key) => {
    fetched.push(key);
    return Promise.resolve(new ArrayBuffer(8));
  });
  return {
    n,
    fetched,
    // Its context, opened by asking for its clock if nothing has yet,
    // as the story does once it opens.
    ctx: () => {
      n.now();
      return FakeContext.made.at(-1)!;
    },
  };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

void suite("Narration, when the audio is interrupted", () => {
  beforeEach(() => {
    FakeContext.made = [];
  });

  void test("in WebKit, a context suspended behind its back is replaced at the next gesture", async () => {
    as(SAFARI);
    const { n, fetched, ctx } = narration();
    const interrupted: string[] = [];
    const renewed: string[] = [];
    n.onInterrupted((why) => interrupted.push(why));
    n.onRenewed((why) => renewed.push(why));
    await n.unlock();
    const first = ctx();
    first.currentTime = 5;
    assert.equal(n.locked, false);
    const played = await n.play([{ start: 4, end: 5, audio: "a" }], 0);
    assert.deepEqual(played, { sound: "on" });
    assert.equal(first.started.length, 1);

    // The machine slept: WebKit suspended the context.
    first.set("suspended");
    assert.deepEqual(interrupted, ["the audio output was suspended"]);
    assert.equal(n.locked, true);
    // Even if WebKit says it is running again, it is not trusted.
    first.set("running");
    assert.equal(n.locked, true);
    // No resume without a gesture in WebKit.
    await n.resumeQuietly();
    assert.equal(FakeContext.made.length, 1);
    const before = n.now();

    // A click anywhere on the page.
    page.dispatchEvent(new Event("pointerdown"));
    await settle();
    assert.equal(FakeContext.made.length, 2, "a fresh context");
    assert.equal(first.state, "closed");
    const fresh = ctx();
    assert.equal(fresh.state, "running");
    assert.equal(n.locked, false);
    assert.deepEqual(renewed, ["the audio output was suspended"]);
    // The clock carries on, so the picture does not jump.
    assert.equal(n.now(), before);
    // What was playing plays again in the fresh context, decoded again
    // from the bytes already fetched.
    assert.equal(fresh.decoded, 1);
    assert.deepEqual(fetched, ["a"]);
    assert.equal(fresh.started.length, 1);
    assert.deepEqual(fresh.started[0], { when: 0, offset: 1 });
  });

  void test("opens no context until one is wanted, as by a story never near the viewport", () => {
    const n = new Narration(() => Promise.resolve(new ArrayBuffer(8)));
    n.muted = true;
    n.muted = false;
    n.stop();
    assert.equal(FakeContext.made.length, 0);
    n.now();
    assert.equal(FakeContext.made.length, 1);
  });

  void test("in WebKit, a context waiting for its first click is not taken for an interrupted one", async () => {
    as(SAFARI);
    const { n, ctx } = narration();
    const interrupted: string[] = [];
    n.onInterrupted((why) => interrupted.push(why));
    await settle();
    assert.equal(ctx().state, "suspended");
    assert.equal(n.describe(), "suspended until a click");
    await n.unlock();
    await settle();
    assert.deepEqual(interrupted, []);
    assert.equal(FakeContext.made.length, 1, "the same context");
    assert.equal(ctx().state, "running");
    // Once it runs, the mix reaches the output.
    assert.equal(ctx().shapers[0]!.to, ctx().destination);
  });

  void test("in Chrome, a suspended context stays, and resumes without a gesture", async () => {
    as(CHROME);
    const { n, ctx } = narration();
    const interrupted: string[] = [];
    n.onInterrupted((why) => interrupted.push(why));
    await n.unlock();
    ctx().set("suspended");
    assert.deepEqual(interrupted, []);
    await n.resumeQuietly();
    assert.equal(ctx().state, "running");
    assert.equal(FakeContext.made.length, 1);
  });

  void test("WebKit's own interrupted state is an interruption anywhere", async () => {
    as(CHROME);
    const { n, ctx } = narration();
    await n.unlock();
    ctx().set("interrupted");
    assert.equal(n.locked, true);
    await n.unlock();
    assert.equal(FakeContext.made.length, 2);
    assert.equal(n.locked, false);
  });

  void test("in WebKit, a page hidden for a long while is not trusted on its return", async (t) => {
    as(SAFARI);
    t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
    const { n } = narration();
    await n.unlock();
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    t.mock.timers.tick(10_000);
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(n.locked, false, "a glance away is fine");
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    t.mock.timers.tick(120_000);
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(n.locked, true);
    assert.match(n.describe(), /interrupted: the page was hidden for 120 s/);
  });
});

void suite("Narration, idle", () => {
  beforeEach(() => {
    FakeContext.made = [];
  });

  /** Lets promise callbacks run, under mocked timers. */
  const flush = async () => {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }
  };

  void test("asks iOS for a player's audio session, which the silent switch does not mute", () => {
    const session = { type: "auto" };
    as(SAFARI, { audioSession: session });
    narration();
    assert.equal(session.type, "playback");
    // Elsewhere there is nothing to ask.
    as(CHROME);
    narration();
  });

  void test("in WebKit, sound idle for a while is suspended by the page, not taken for an interruption, and resumes for the next turn without a click", async (t) => {
    as(SAFARI);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { n, ctx } = narration();
    const interrupted: string[] = [];
    n.onInterrupted((why) => interrupted.push(why));
    await n.unlock();
    const c = ctx();
    c.currentTime = 2;
    await n.play([{ start: 0, end: 1, audio: "a" }], 0);
    // Playing, it is never suspended, however long the turn.
    t.mock.timers.tick(60_000);
    assert.equal(c.suspended, 0);
    // The turn over, sound idles a few seconds, then lets the device go.
    n.stop();
    t.mock.timers.tick(4000);
    assert.equal(c.suspended, 0, "not between turns");
    t.mock.timers.tick(2000);
    assert.equal(c.suspended, 1);
    assert.equal(c.state, "suspended");
    assert.deepEqual(interrupted, [], "its own suspension");
    assert.equal(n.locked, false, "no click is needed");
    assert.equal(n.describe(), "suspended while idle");
    // The next turn wakes it: the same context, no gesture.
    c.currentTime = 10;
    const played = n.play([{ start: 0, end: 1, audio: "a" }], 9.5);
    await flush();
    assert.equal(c.state, "running");
    assert.deepEqual(await played, { sound: "on" });
    assert.equal(FakeContext.made.length, 1);
    assert.equal(n.locked, false);
  });

  void test("a muted turn wakes the clock the picture follows, and a ringing key keeps sound up", async (t) => {
    as(CHROME);
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const { n, ctx } = narration();
    await n.unlock();
    const c = ctx();
    n.stop();
    t.mock.timers.tick(6000);
    assert.equal(c.state, "suspended");
    n.muted = true;
    void n.play([{ start: 0, end: 1, audio: "a" }], 0);
    await flush();
    assert.equal(c.state, "running", "muted, the picture still runs");
    t.mock.timers.tick(60_000);
    assert.equal(c.suspended, 1, "not while the muted turn runs");
    n.muted = false;
    n.stop();
    t.mock.timers.tick(6000);
    assert.equal(c.suspended, 2);
    // A key pressed at rest wakes it, and it rests again once the note
    // has rung out.
    n.strike([440], voiceOf("sine", undefined, 0.3), false);
    await flush();
    assert.equal(c.state, "running");
    t.mock.timers.tick(1000);
    assert.equal(c.suspended, 2, "the note still rings");
    t.mock.timers.tick(20_000);
    assert.equal(c.suspended, 3);
  });

  void test("a fresh context is reported once it has started", async () => {
    as(SAFARI);
    const { n, ctx } = narration();
    await n.unlock();
    ctx().set("interrupted");
    const reports: string[] = [];
    n.onRenewed(() => reports.push(n.describe()));
    await n.unlock();
    assert.deepEqual(reports, ["running"]);
  });
});

void suite("Narration, saying whether a chapter sounds", () => {
  beforeEach(() => {
    FakeContext.made = [];
    as(CHROME);
  });

  void test("muted, it says so", async () => {
    const { n } = narration();
    n.muted = true;
    assert.deepEqual(await n.play([{ start: 0, end: 1, audio: "a" }], 0), {
      sound: "off",
      why: "the player is muted",
    });
  });

  void test("waiting for a click, it says the browser's audio is suspended", async () => {
    const { n } = narration();
    const r = await n.play([{ start: 0, end: 1, audio: "a" }], 0);
    assert.equal(r?.sound, "off");
    assert.match(r?.why ?? "", /suspended, waiting for a click/);
  });

  void test("a click that plays a turn and starts its sound is not reported silent", async () => {
    // The browser starts sound a moment after the click; the turn the
    // click plays starts at once. Reported before the sound started,
    // the turn was said to wait for a click it had already had.
    const { n, ctx } = narration();
    let start!: () => void;
    ctx().resume = () =>
      new Promise<void>((resolve) => {
        start = () => {
          ctx().set("running");
          resolve();
        };
      });
    const clicked = n.unlock();
    const played = n.play([{ start: 0, end: 1, audio: "a" }], 0);
    await settle();
    start();
    await clicked;
    assert.deepEqual(await played, { sound: "on" });
    // A click the browser does not let start sound is still said.
    const refused = narration();
    refused.ctx().resume = () => Promise.resolve();
    void refused.n.unlock();
    const silent = await refused.n.play([{ start: 0, end: 1, audio: "a" }], 0);
    assert.match(silent?.why ?? "", /suspended, waiting for a click/);
  });

  void test("without audio for its lines, it says the narration never arrived", async () => {
    const { n } = narration();
    await n.unlock();
    assert.deepEqual(
      await n.play([{ start: 0, end: 1, audio: undefined }], 0),
      {
        sound: "off",
        why: "its narration audio never arrived",
      },
    );
  });

  void test("past every line, it has nothing to say", async () => {
    const { n, ctx } = narration();
    await n.unlock();
    ctx().currentTime = 10;
    assert.equal(await n.play([{ start: 0, end: 1, audio: "a" }], 0), null);
  });

  void test("describes its state for the ready report", () => {
    const { n } = narration();
    assert.equal(n.describe(), "suspended until a click");
  });
});

void suite("Narration, when a press starts no sound", () => {
  /** The page's clock, in milliseconds, moved with the timers. */
  let at = 0;
  beforeEach(() => {
    FakeContext.made = [];
    as(CHROME);
    at = 1000;
    mock.timers.enable({ apis: ["setTimeout"] });
    mock.method(performance, "now", () => at);
  });
  afterEach(() => {
    mock.timers.reset();
    mock.restoreAll();
  });

  const LINES = [{ start: 0, end: 2, audio: "a" }];

  /** Lets promise callbacks run, under mocked timers. */
  const flush = async () => {
    for (let i = 0; i < 20; i++) {
      await Promise.resolve();
    }
  };
  /** Time passes on the page, and on no context. */
  const pass = async (ms: number) => {
    at += ms;
    mock.timers.tick(ms);
    await flush();
  };
  /** A narration, what it said of its sound, and how its resumes end. */
  const opened = (resume: () => Promise<void>) => {
    const { n, ctx } = narration();
    const said: string[] = [];
    n.onSilent(() => said.push("silent"));
    n.onWaiting(() => said.push("waiting"));
    n.onUnlocked(() => said.push("unlocked"));
    n.onHeard(() => said.push("heard"));
    const c = ctx();
    c.resume = resume;
    return { n, c, said };
  };
  const never = () => new Promise<void>(() => undefined);
  const near = (a: number, b: number) =>
    assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

  void test("a context that never runs: the story plays on in silence, on the page's clock", async () => {
    const { n, c, said } = opened(never);
    page.click();
    void n.unlock();
    const t0 = n.now();
    const played = n.play(LINES, t0);
    await flush();
    // Sound may be about to start, so the picture waits for it.
    await pass(900);
    near(n.now(), t0);
    assert.equal(n.silent, false);
    await pass(100);
    assert.deepEqual(said, ["silent"], "no second click is asked for");
    assert.equal(n.silent, true);
    assert.equal(n.locked, false);
    assert.equal(c.started.length, c.stopped.length, "nothing left to sound");
    const result = await played;
    assert.equal(result?.sound, "off");
    assert.match(result?.why ?? "", /did not start .* plays in silence/);
    assert.match(n.describe(), /^suspended though a press asked for sound/);
    const t1 = n.now();
    await pass(1500);
    near(n.now(), t1 + 1.5);
    // The next turn, with no press, goes straight on too.
    const next = await n.play(LINES, n.now());
    assert.equal(next?.sound, "off");
    const t2 = n.now();
    await pass(500);
    near(n.now(), t2 + 0.5);
    assert.deepEqual(said, ["silent"]);
  });

  void test("a resume refused: in silence at once, with no wait", async () => {
    const { n, said } = opened(() => Promise.reject(new Error("no output")));
    page.click();
    const pressed = n.unlock();
    const t0 = n.now();
    void n.play(LINES, t0);
    await pressed;
    await flush();
    assert.deepEqual(said, ["silent"]);
    const t1 = n.now();
    near(t1, t0);
    await pass(500);
    near(n.now(), t1 + 0.5);
  });

  void test("a context that runs late: the line under way takes up its sound where it is", async () => {
    const { n, c, said } = opened(never);
    page.click();
    void n.unlock();
    const t0 = n.now();
    void n.play(LINES, t0);
    await flush();
    await pass(1000);
    await pass(500);
    const before = c.started.length;
    const now = n.now();
    near(now, t0 + 0.5);
    c.set("running");
    await flush();
    near(n.now(), now);
    assert.equal(n.silent, false);
    assert.equal(n.describe(), "running");
    assert.deepEqual(said, ["silent", "unlocked", "heard"]);
    assert.equal(c.started.length, before + 1);
    near(c.started.at(-1)!.when, 0);
    near(c.started.at(-1)!.offset, 0.5);
    // The context's clock counts from here, and the page's doesn't.
    c.currentTime = 0.25;
    at += 9000;
    near(n.now(), now + 0.25);
  });

  void test("run within the wait, the line sounds from its first word", async () => {
    const { n, c, said } = opened(never);
    page.click();
    void n.unlock();
    const t0 = n.now();
    void n.play(LINES, t0);
    await flush();
    await pass(400);
    c.set("running");
    await pass(5000);
    assert.deepEqual(said, ["unlocked"]);
    assert.deepEqual(c.started, [{ when: 0, offset: 0 }]);
    assert.deepEqual(c.stopped, []);
    near(n.now(), t0);
  });

  void test("with no press of the person's here, it asks for one instead", async () => {
    const { n, said } = opened(never);
    // As a script's click, or a press on the page around the view.
    page.click(false);
    void n.unlock();
    const t0 = n.now();
    const played = n.play(LINES, t0);
    await flush();
    await pass(1000);
    assert.deepEqual(said, ["waiting"]);
    assert.equal(n.silent, false);
    assert.equal(n.locked, true);
    near(n.now(), t0);
    assert.match((await played)?.why ?? "", /waiting for a click/);
  });

  void test("a turn with nothing to sound waits for no sound", async () => {
    const { n, c, said } = opened(never);
    const t0 = n.now();
    void n.play([{ start: 0, end: 2, audio: undefined }], t0);
    await pass(700);
    near(n.now(), t0 + 0.7);
    c.set("running");
    near(n.now(), t0 + 0.7);
    assert.deepEqual(said, ["unlocked"]);
    assert.deepEqual(c.started, []);
  });

  void test("a key played in silence is not heard later, when sound comes", async () => {
    const { n, c } = opened(never);
    page.click();
    void n.unlock();
    await pass(1000);
    assert.equal(n.silent, true);
    n.strike([440], voiceOf("sine", undefined, 0.3), false);
    await pass(60_000);
    assert.equal(c.started.length, 1);
    assert.deepEqual(c.stopped, [0]);
  });

  void test("in WebKit, sound lost while it plays in silence is no interruption, and the next press replaces the context", async () => {
    as(SAFARI);
    const { n, c } = opened(never);
    const interrupted: string[] = [];
    n.onInterrupted((why) => interrupted.push(why));
    page.click();
    void n.unlock();
    const t0 = n.now();
    void n.play(LINES, t0);
    await flush();
    await pass(1000);
    c.set("interrupted");
    await pass(500);
    assert.deepEqual(interrupted, []);
    near(n.now(), t0 + 0.5);
    page.click();
    await n.unlock();
    await flush();
    assert.equal(FakeContext.made.length, 2);
    assert.equal(n.silent, false);
    near(n.now(), t0 + 0.5);
    near(FakeContext.made[1]!.started.at(-1)!.offset, 0.5);
  });
});

void suite("Narration, playing a turn's notes", () => {
  beforeEach(() => {
    FakeContext.made = [];
    as(CHROME);
  });

  const voice = voiceOf("sine", undefined, 0.3);

  void test("starts each note at its time, on the music bus, and dips the music, never the voice, while a line speaks", async () => {
    const { n, ctx } = narration();
    await n.unlock();
    const c = ctx();
    c.currentTime = 1;
    // The limiter's input first, then the voice's bus and the music's.
    const [, voiceBus, musicBus] = c.gains;
    await n.play([{ start: 0.5, end: 1.5, audio: "a" }], 1, [
      { start: 2, end: 2.5, freq: 440, voice },
      // Under way already: it starts part-way through.
      { start: -0.2, end: 0.4, freq: 330, voice },
    ]);
    assert.deepEqual(
      c.started
        .slice(0, 2)
        .map(({ when, offset }) => [when, Math.round(offset * 1e6) / 1e6]),
      [
        [3, 0],
        [1, 0.2],
      ],
    );
    // Notes go to the music bus, each through a level of its own; the
    // line, after them, to the voice's.
    const [first, second, line] = c.wired as {
      to?: unknown;
      gain?: FakeParam;
    }[];
    assert.equal(first!.to, musicBus);
    assert.equal(second!.to, musicBus);
    assert.equal(line, voiceBus);
    // The music goes down to the dip just before the line, from 1.5 to
    // 2.5 on the audio clock, and back up after it.
    assert.deepEqual(musicBus!.gain.events, [
      "set 1.00 at 1.00",
      "ramp 1.00 at 1.44",
      "ramp 0.40 at 1.50",
      "ramp 0.40 at 2.50",
      "ramp 1.00 at 2.75",
    ]);
    // The voice is never turned down.
    assert.deepEqual(voiceBus!.gain.events, []);
    // Stopped, the music is whole again, and each note fades rather
    // than cut off mid-wave.
    n.stop();
    assert.deepEqual(musicBus!.gain.events, ["set 1.00 at 1.00"]);
    assert.deepEqual(voiceBus!.gain.events, []);
    assert.deepEqual(first!.gain!.events, ["fade to 0.00 at 1.00"]);
  });

  void test("a line with no audio dips nothing", async () => {
    const { n, ctx } = narration();
    await n.unlock();
    const c = ctx();
    const [, , musicBus] = c.gains;
    await n.play([{ start: 0, end: 2, audio: undefined }], 0, [
      { start: 0.5, end: 1, freq: 440, voice },
    ]);
    // Only play's own reset to full level: nothing goes down.
    assert.deepEqual(musicBus!.gain.events, ["set 1.00 at 0.00"]);
  });

  void test("a key pressed sounds now, on the music bus, held until let go, and fades as a note does", async () => {
    const { n, ctx } = narration();
    await n.unlock();
    const c = ctx();
    c.currentTime = 5;
    const [, voiceBus, musicBus] = c.gains;
    // A chord, as a whole node pressed sounds.
    const release = n.strike([261.6, 329.6], voice, true);
    assert.deepEqual(c.started, [
      { when: 5, offset: 0 },
      { when: 5, offset: 0 },
    ]);
    // Both through one level of their own, into the music bus, which
    // dips under a spoken line; the voice's bus is not touched.
    const level = c.wired[0] as { to: unknown; gain: FakeParam };
    assert.equal(c.wired[1], level);
    assert.equal(level.to, musicBus);
    assert.deepEqual(voiceBus!.gain.events, []);
    // Let go a moment later: it falls over the synthesizer's release.
    c.currentTime = 5.4;
    release();
    assert.deepEqual(level.gain.events, [
      `curve 1.00..0.00 at 5.40 over ${releaseOf(voice).toFixed(2)}`,
    ]);
    assert.deepEqual(c.stopped, [
      5.4 + releaseOf(voice),
      5.4 + releaseOf(voice),
    ]);
    // Letting go twice does nothing more.
    release();
    assert.equal(level.gain.events.length, 1);
  });

  void test("a key held past its longest lets go by itself, and a tap needs no release", async () => {
    const { n, ctx } = narration();
    await n.unlock();
    const c = ctx();
    const release = n.strike([440], voice, true);
    const level = c.wired[0] as { gain: FakeParam };
    c.currentTime = PRESS_HOLD + 0.1;
    release();
    assert.deepEqual(level.gain.events, [], "already let go by its envelope");
    // A tap's buffer is shorter: held for TAP_HOLD, then its release.
    n.strike([440], voice, false);
    assert.equal(c.started.length, 2);
  });

  void test("a key pressed before any sound may play starts it, and muted it is silent", async () => {
    const { n, ctx } = narration();
    const c = ctx();
    assert.equal(c.state, "suspended");
    n.strike([440], voice, true);
    await settle();
    assert.equal(
      c.state,
      "running",
      "the press is the gesture sound waits for",
    );
    assert.equal(c.started.length, 1);
    // Muting fades the note still held, and letting it go then does
    // nothing more to it.
    const release = n.strike([440], voice, true);
    const level = c.wired[1] as { gain: FakeParam };
    n.muted = true;
    release();
    assert.deepEqual(level.gain.events, ["fade to 0.00 at 0.00"]);
    n.strike([440], voice, true);
    assert.equal(c.started.length, 2);
  });

  void test("muted, it plays no notes", async () => {
    const { n, ctx } = narration();
    await n.unlock();
    n.muted = true;
    await n.play([], 0, [{ start: 0, end: 1, freq: 440, voice }]);
    assert.deepEqual(ctx().started, []);
  });
});

void suite(
  "Narration's clock, muted with no gesture to let sound start",
  () => {
    /** The page's clock, in milliseconds, moved by hand. */
    let page = 0;
    beforeEach(() => {
      FakeContext.made = [];
      page = 1000;
      mock.method(performance, "now", () => page);
    });
    afterEach(() => {
      mock.restoreAll();
    });

    void test("counts on the page's clock while the context can't run", () => {
      const { n, ctx } = narration();
      n.muted = true;
      assert.equal(ctx().state, "suspended");
      const t0 = n.now();
      page += 1500;
      assert.ok(Math.abs(n.now() - t0 - 1.5) < 1e-9);
    });

    void test("hands back to the context's clock once it runs, carrying the time on", () => {
      const { n, ctx } = narration();
      n.muted = true;
      const c = ctx();
      const t0 = n.now();
      page += 1500;
      // A gesture lets it run, its own clock at 0: no step back.
      c.set("running");
      assert.ok(Math.abs(n.now() - t0 - 1.5) < 1e-9);
      c.currentTime = 0.5;
      page += 9000;
      assert.ok(
        Math.abs(n.now() - t0 - 2) < 1e-9,
        "the context's clock counts now",
      );
    });

    void test("unmuted, a context that can't run stands still, and the time carries over", () => {
      const { n, ctx } = narration();
      n.muted = true;
      ctx();
      const t0 = n.now();
      page += 1000;
      n.muted = false;
      const t1 = n.now();
      assert.ok(Math.abs(t1 - t0 - 1) < 1e-9);
      page += 1000;
      assert.equal(n.now(), t1);
    });
  },
);
