/**
 * A video of the whole story, as the viewer plays it straight through:
 * every turn in sequence, scene cuts and all, each frame drawn by the
 * same player, with the narration placed where the viewer plays each
 * line and captions timed line by line.
 *
 * This is the part any host can use. It decides what each frame shows,
 * where each line of narration sounds and when each caption shows, and
 * draws frames as SVG, and mixes the story's own sound under the voice
 * (mixBlock). Rasterizing and encoding are the host's: resvg and ffmpeg
 * locally (host-local's video.ts), the browser's canvas and WebCodecs
 * on the hosted site (packages/viewer's video/).
 */

import type {
  PlayFrame,
  Player,
  Shaper,
  ToneState,
  Voice,
} from "@vizmode/scene";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  REST,
  ToneRenderer,
  bidiLevels,
  visualOrder,
  duckPoints,
  frameToSvg,
  levelAt,
  limit,
  noteSamples,
  paths,
  renderNote,
  wordsOf,
} from "@vizmode/scene";
import type { BeatEntry, Session } from "./session.ts";
import type { CardPage, CardSource } from "./card.ts";
import {
  CARD_FADE,
  CardPainter,
  cardPageAt,
  cardPages,
  cardSources,
} from "./card.ts";
import { drawn } from "./engine.ts";
import { footnoteNumbers, footnoteText, footnotes } from "./sources.ts";
import type { Timeline } from "./timeline.ts";
import { locate, storyTimeline } from "./timeline.ts";

/**
 * Captions as a track a player can turn on and off, drawn into the
 * picture as the viewer draws them, or left out.
 */
export type CaptionMode = "soft" | "burn" | "off";

export interface VideoOptions {
  /** In pixels; the height follows the 16:9 frame. */
  readonly width?: number;
  readonly fps?: number;
  readonly captions?: CaptionMode;
}

export const VIDEO_DEFAULTS = {
  width: 1920,
  fps: 30,
  captions: "soft",
} as const satisfies Required<VideoOptions>;

/** How far an export has got, for a progress bar or line. */
export interface VideoProgress {
  readonly done: number;
  readonly total: number;
  readonly message: string;
}

/** What a host is asked for when it makes a video of a story. */
export interface VideoRequest extends VideoOptions {
  /** Called as the export goes; `done` only grows. */
  readonly progress?: (p: VideoProgress) => void;
  /** Stops the export, leaving nothing behind. */
  readonly signal?: AbortSignal;
}

/** A finished video file, and what is in it. */
export interface VideoFile {
  readonly path: string;
  readonly bytes: number;
  readonly frames: number;
  /** In seconds. */
  readonly duration: number;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly captions: CaptionMode;
  /** Lines with narration in the video, of all the story's lines. */
  readonly voiced: number;
  readonly lines: number;
}

/** A line of narration, and where in the story it starts sounding. */
export interface Narration {
  readonly beat: string;
  readonly line: string;
  /** The asset key of the line's audio. */
  readonly audio: string;
  /** Seconds from the start of the story. */
  readonly at: number;
  /** When the voice finishes the line, in the same seconds. */
  readonly end: number;
}

/** A note a play step sounds, and where in the story. */
export interface StoryNote {
  readonly beat: string;
  readonly label: string;
  readonly freq: number;
  readonly voice: Voice;
  /** Seconds from the start of the story. */
  readonly start: number;
  /** When it is let go; it rings for its release after. */
  readonly end: number;
}

/**
 * A caption: a line's words, on screen while the line is spoken, and
 * through its rest when it has one, as the viewer shows it.
 */
export interface CaptionCue {
  readonly beat: string;
  readonly line: string;
  /** The line as written, without its footnote marks. */
  readonly text: string;
  /** The footnote numbers of the sources the line cites, when it cites any. */
  readonly marks?: readonly number[];
  readonly start: number;
  readonly end: number;
}

/** A caption's text as a video shows it: its line, then its footnote marks. */
export function cueText(cue: Pick<CaptionCue, "text" | "marks">): string {
  const text = cue.text.replace(/\s+/g, " ").trim();
  return cue.marks === undefined || cue.marks.length === 0
    ? text
    : `${text} ${footnoteText(cue.marks)}`;
}

export interface VideoPlan {
  readonly timeline: Timeline;
  readonly fps: number;
  /** How many frames the video has. */
  readonly frames: number;
  /** Its length in seconds: the frames at the frame rate. */
  readonly duration: number;
  readonly narration: readonly Narration[];
  /** Lines with no audio: silent in the video, captioned all the same. */
  readonly unvoiced: readonly {
    readonly beat: string;
    readonly line: string;
  }[];
  readonly cues: readonly CaptionCue[];
  /** The notes play steps sound, in story time. */
  readonly notes: readonly StoryNote[];
  /**
   * The card of the story's sources it closes on, when it asks for one:
   * held after the story's end, from `start` for `seconds`, its pages
   * in turn when its sources are more than a page holds.
   */
  readonly card?: {
    readonly sources: readonly CardSource[];
    readonly pages: readonly CardPage[];
    readonly start: number;
    readonly seconds: number;
  };
}

/**
 * Plans a video of a player's chapters, which are `beats`, in order.
 *
 * Frame k shows the story at k / fps seconds, except the last, which
 * shows the story's end, where the viewer comes to rest. So the video
 * ends on the settled picture rather than a frame short of it. A story
 * that closes on its sources card holds its end under the card a few
 * seconds more, unless `card` is false, for a host that cannot draw it.
 */
export function planVideo(
  player: Player,
  beats: readonly BeatEntry[],
  fps: number,
  options: { readonly card?: boolean } = {},
): VideoPlan {
  const tl = storyTimeline(player);
  const numbered = footnotes(beats);
  const listed =
    options.card !== false && beats.at(-1)?.sourcesCard === true
      ? cardSources(numbered)
      : [];
  const pages = cardPages(listed.length);
  const card =
    listed.length === 0
      ? undefined
      : {
          sources: listed,
          pages,
          start: tl.total,
          seconds: pages.reduce((sum, p) => sum + p.seconds, 0),
        };
  const frames = Math.max(
    1,
    Math.ceil((tl.total + (card?.seconds ?? 0)) * fps - 1e-9),
  );
  const narration: Narration[] = [];
  const unvoiced: { beat: string; line: string }[] = [];
  const cues: CaptionCue[] = [];
  const notes: StoryNote[] = [];
  tl.spans.forEach((span, i) => {
    const entry = beats[i]!;
    // A turn's own clock starts after its scene cut, as the viewer
    // schedules its lines and notes.
    const zero = span.start + span.cut;
    for (const n of player.notes(i)) {
      notes.push({
        beat: entry.id,
        label: n.label,
        freq: n.freq,
        voice: n.voice,
        start: zero + n.start,
        end: zero + n.end,
      });
    }
    for (const line of player.schedule(i).lines) {
      const audio = entry.lines.find((l) => l.id === line.id)?.audio;
      if (audio === undefined) {
        unvoiced.push({ beat: entry.id, line: line.id });
      } else {
        narration.push({
          beat: entry.id,
          line: line.id,
          audio,
          at: zero + line.start,
          end: zero + line.end,
        });
      }
      const marks = footnoteNumbers(line.cite, numbered.numbers);
      cues.push({
        beat: entry.id,
        line: line.id,
        text: line.text,
        ...(marks.length === 0 ? {} : { marks }),
        start: zero + line.start,
        end: Math.min(
          zero + line.end + (line.rest === true ? REST : 0),
          span.end,
        ),
      });
    }
  });
  return {
    timeline: tl,
    fps,
    frames,
    duration: frames / fps,
    narration,
    unvoiced,
    cues,
    notes,
    ...(card === undefined ? {} : { card }),
  };
}

/**
 * The chapter frame `k` shows, and the time into it, counting its scene
 * cut, as the player's `frame(index, t, "sequence")` takes them.
 */
export function frameMoment(
  plan: Pick<VideoPlan, "timeline" | "fps" | "frames">,
  k: number,
): { index: number; t: number } {
  // Past the story's end, under its sources card, the end holds.
  const at =
    k >= plan.frames - 1
      ? plan.timeline.total
      : Math.min(k / plan.fps, plan.timeline.total);
  const { index, offset } = locate(plan.timeline, at);
  return { index, t: offset };
}

/** Checks options as a model or a person wrote them, filling defaults. */
export function videoOptions(given: VideoOptions = {}): Required<VideoOptions> {
  const width = given.width ?? VIDEO_DEFAULTS.width;
  const fps = given.fps ?? VIDEO_DEFAULTS.fps;
  const captions = given.captions ?? VIDEO_DEFAULTS.captions;
  if (
    !Number.isInteger(width) ||
    width < 320 ||
    width > 3840 ||
    width % 2 !== 0 ||
    videoHeight(width) % 2 !== 0
  ) {
    throw new Error(
      `width: ${String(width)} won't do; a video's width is an even number of pixels from 320 to 3840 whose 16:9 height is even too, such as 1280, 1920 or 3840`,
    );
  }
  if (!Number.isInteger(fps) || fps < 1 || fps > 60) {
    throw new Error(
      `fps: ${String(fps)} won't do; give a whole number of frames a second from 1 to 60, such as 24, 30 or 60`,
    );
  }
  if (!(["soft", "burn", "off"] as const).includes(captions)) {
    throw new Error(
      `captions: "${String(captions)}" won't do; give "soft" (a track the player can turn on), "burn" (drawn into the picture) or "off"`,
    );
  }
  return { width, fps, captions };
}

/** A video's height for its width: the 16:9 frame, as frameToSvg draws it. */
export function videoHeight(width: number): number {
  return Math.round((width * FRAME_HEIGHT) / FRAME_WIDTH);
}

/** A story ready to be drawn frame by frame. */
export interface StoryVideo {
  readonly plan: VideoPlan;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly captions: CaptionMode;
  readonly title?: string;
  readonly description?: string;
  /** Frame `k` as an SVG document of the video's size. */
  frame(k: number): Promise<string>;
  /**
   * Readies `sound(rate)` where the story is drawn in another process
   * (host-local's engine): awaited before it, once every frame is drawn.
   */
  prepareSound?(rate: number): Promise<void>;
  /** Lets go of what drawing it holds, where that is another process. */
  close?(): Promise<void>;
  /** Where frame `k` is, in words, for an error about it. */
  describe(k: number): string;
  /**
   * The story's own sound, its notes and Tones, at `rate` samples a
   * second, to mix under the narration: null when it has none. Best
   * asked for once every frame is drawn, since drawing a frame notes
   * its Tones; any frame not drawn is evaluated for them.
   */
  sound(rate: number): StorySound | null;
}

/**
 * A story's notes and Tones, rendered offline by the synthesizer the
 * viewer uses, and how far they dip under the narration.
 */
export interface StorySound {
  /**
   * Readies the samples from `from` for the next render and levels,
   * where the sound is made in another process: awaited before each
   * block (host-local's child engine).
   */
  prepare?(from: number, n: number): Promise<void>;
  /**
   * Adds the sound's samples, mono, into `out` from sample `from`. Call
   * in order, block after block: a Tone keeps its phase across them.
   */
  render(out: Float32Array, from: number): void;
  /**
   * Writes the level of the notes and Tones into `out` from sample
   * `from`, each sample's gain: 1, and less while a line is spoken. The
   * narration itself is never turned down.
   */
  levels(out: Float32Array, from: number): void;
}

/**
 * Prepares a video of a session's whole story. The narration not yet
 * spoken is spoken first, so the video has every voice it can, and the
 * schedule is resolved against it.
 */
export async function storyVideo(
  session: Session,
  options: VideoOptions = {},
): Promise<StoryVideo> {
  const o = videoOptions(options);
  const record = session.record;
  if (record.beats.length === 0) {
    throw new Error(
      "nothing has been committed yet, so there is no story to make a video of",
    );
  }
  // A video narrates nothing: lines without narration show captions,
  // unless the owner narrates the story first (notebooks/costs.md,
  // 2026-12-11).
  await session.speechDone();
  const elsewhere = await session.video(o);
  if (elsewhere !== null) {
    return elsewhere;
  }
  return videoOf(
    {
      player: session.player(),
      beats: record.beats,
      images: await session.imageHrefs(),
      ...(session.host.shaper === undefined
        ? {}
        : { shaper: session.host.shaper }),
      ...(record.title === undefined ? {} : { title: record.title }),
      ...(record.description === undefined
        ? {}
        : { description: record.description }),
    },
    o,
  );
}

/**
 * A story as any host that plays it holds it: a player loaded with its
 * chapters and their narration timing, the beats it was loaded from,
 * and its pictures. The local server has one from its session; a
 * browser has one from the page that carries the story.
 */
export interface VideoSource {
  readonly player: Player;
  /** The player's chapters, in order, as committed. */
  readonly beats: readonly BeatEntry[];
  /** A picture's data: URL by asset key. */
  readonly images: (key: string) => string | undefined;
  /** Needed only to burn captions in, which are shaped like any text. */
  readonly shaper?: Shaper;
  readonly title?: string;
  readonly description?: string;
}

/**
 * Prepares a video of a story a host already plays. Every frame is the
 * player's own picture at its moment, so a video made by the local
 * server and one made in a browser show the same story the same way.
 */
export function videoOf(
  source: VideoSource,
  options: VideoOptions = {},
): StoryVideo {
  const o = videoOptions(options);
  const { player, beats, images, shaper } = source;
  if (beats.length === 0) {
    throw new Error(
      "nothing has been committed yet, so there is no story to make a video of",
    );
  }
  // The sources card is shaped text: a host with no shaper here, which
  // draws elsewhere, leaves it out.
  const plan = planVideo(player, beats, o.fps, {
    card: shaper !== undefined,
  });
  if (o.captions === "burn" && shaper === undefined) {
    throw new Error(
      "this host draws elsewhere, so it cannot burn captions into a video here",
    );
  }
  const painter =
    o.captions === "burn" && shaper !== undefined
      ? new CaptionPainter(shaper, o.width)
      : null;
  const card =
    plan.card !== undefined && shaper !== undefined
      ? new CardPainter(
          shaper,
          o.width,
          videoHeight(o.width),
          plan.card.sources,
          plan.card.pages,
        )
      : null;
  // Each line's footnote marks, for its burned caption.
  const marks = new Map(
    plan.cues.map((c) => [`${c.beat}/${c.line}`, c.marks] as const),
  );
  // The Tones each frame sounds, noted as it is drawn, so the sound
  // follows the picture without evaluating it twice.
  const tones = new Map<number, readonly ToneState[]>();
  const tonesAt = (k: number): readonly ToneState[] => {
    if (k < 0 || k >= plan.frames) {
      return [];
    }
    let found = tones.get(k);
    if (found === undefined) {
      const { index, t } = frameMoment(plan, k);
      // Heard, not seen, so it waits for no search (scene's steps.ts).
      found =
        player.without(() => player.frame(index, t, "sequence")).tones ?? [];
      tones.set(k, found);
    }
    return found;
  };
  return {
    plan,
    width: o.width,
    height: videoHeight(o.width),
    fps: o.fps,
    captions: o.captions,
    ...(source.title === undefined ? {} : { title: source.title }),
    ...(source.description === undefined
      ? {}
      : { description: source.description }),
    async frame(k) {
      const { index, t } = frameMoment(plan, k);
      // As the viewer plays the story through from its start: every
      // chapter in sequence, its clocks running from the story's start,
      // and nobody touching a control.
      const frame = await drawn(() => player.frame(index, t, "sequence"));
      tones.set(k, frame.tones ?? []);
      const svg = frameToSvg(frame, { width: o.width, images });
      const at = k / plan.fps;
      // Under the card the story has ended, and no caption shows.
      const over =
        card !== null && plan.card !== undefined && at >= plan.card.start
          ? await cardFrame(
              card,
              plan.card.pages,
              at - plan.card.start,
              1 / plan.fps,
            )
          : "";
      const line = frame.caption;
      const caption =
        over !== "" || painter === null || line === null
          ? ""
          : painter.draw(line, marks.get(`${beats[index]!.id}/${line.line}`));
      const added = caption + over;
      return added === "" ? svg : svg.replace(/<\/svg>$/, `${added}</svg>`);
    },
    describe(k) {
      const { index, t } = frameMoment(plan, k);
      const at = k / plan.fps;
      return `frame ${k} at ${clock(at)}, ${beats[index]!.id} at ${t.toFixed(2)} s`;
    },
    sound(rate) {
      const toned = Array.from({ length: plan.frames }, (_, k) => k).some(
        (k) => tonesAt(k).length > 0,
      );
      if (plan.notes.length === 0 && !toned) {
        return null;
      }
      return storySound(plan, rate, toned ? tonesAt : null);
    },
  };
}

/**
 * The story's notes and Tones as one source of samples. Notes are
 * rendered as their blocks reach them and let go once past, so a long
 * story never holds them all. Tones are sampled once a frame, as the
 * picture is, and glide between frames.
 */
function storySound(
  plan: VideoPlan,
  rate: number,
  tones: ((k: number) => readonly ToneState[]) | null,
): StorySound {
  const notes = [...plan.notes].sort((a, b) => a.start - b.start);
  const rendered = new Map<StoryNote, { at: number; samples: Float32Array }>();
  const toneRenderer =
    tones === null ? null : new ToneRenderer(rate, plan.fps, tones);
  const points = duckPoints(
    plan.narration.map((line) => ({ start: line.at, end: line.end })),
  );
  return {
    render(out, from) {
      const to = from + out.length;
      for (const n of notes) {
        const at = Math.round(n.start * rate);
        if (at >= to) {
          break;
        }
        let r = rendered.get(n);
        if (r === undefined) {
          if (at + noteSamples({ ...n, held: n.end - n.start }, rate) <= from) {
            continue;
          }
          r = {
            at,
            samples: renderNote(
              { freq: n.freq, voice: n.voice, held: n.end - n.start },
              rate,
            ),
          };
          rendered.set(n, r);
        }
        const start = Math.max(from, r.at);
        const end = Math.min(to, r.at + r.samples.length);
        for (let i = start; i < end; i++) {
          out[i - from]! += r.samples[i - r.at]!;
        }
        if (r.at + r.samples.length <= to) {
          rendered.delete(n);
        }
      }
      toneRenderer?.render(out, from);
    },
    levels(out, from) {
      // The points are few and time only moves on, so they are walked
      // once a block rather than searched for every sample.
      let p = 0;
      for (let i = 0; i < out.length; i++) {
        const t = (from + i) / rate;
        while (p < points.length && points[p]![0] < t) {
          p++;
        }
        if (p === 0 || p === points.length) {
          out[i] = levelAt(points, t);
        } else {
          const [t0, v0] = points[p - 1]!;
          const [t1, v1] = points[p]!;
          out[i] = t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
        }
      }
    },
  };
}

/** The sample rate a video's sound is mixed at, as AAC usually is. */
export const VIDEO_RATE = 48_000;

/**
 * Mixes the story's own sound into a block of the narration, in place,
 * as the viewer plays them: `stereo` holds `n` interleaved stereo
 * samples of narration from sample `from`, at its own level, which is
 * never turned down. The notes and Tones are added beneath it, dipped
 * while a line is spoken, and everything goes through the limiter the
 * viewer plays through. Every host's video mixes its sound here, a
 * block after another in order, since a Tone keeps its phase.
 */
export function mixBlock(
  stereo: Float32Array,
  n: number,
  from: number,
  sound: StorySound | null,
): void {
  const music = new Float32Array(n);
  const levels = new Float32Array(n).fill(1);
  sound?.render(music, from);
  sound?.levels(levels, from);
  for (let i = 0; i < n; i++) {
    const m = music[i]! * levels[i]!;
    stereo[2 * i] = limit(stereo[2 * i]! + m);
    stereo[2 * i + 1] = limit(stereo[2 * i + 1]! + m);
  }
}

/** Captions as SubRip, the text track ffmpeg turns into an MP4's. */
export function srt(cues: readonly CaptionCue[]): string {
  return cues
    .filter((c) => c.end > c.start)
    .map(
      (c, i) =>
        `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${cueText(c)}\n`,
    )
    .join("\n");
}

function srtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

/**
 * The sources card in the frame `t` seconds after it comes, which
 * lasts `frame` seconds: fading in over its first page, then each page
 * in its turn, the scrim held under them.
 */
function cardFrame(
  card: CardPainter,
  pages: readonly CardPage[],
  t: number,
  frame: number,
): Promise<string> {
  const { page } = cardPageAt(pages, t);
  return card.draw(page === 0 ? (t + frame) / CARD_FADE : 1, page);
}

/** `1:05` for 65 seconds. */
function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The viewer's caption in pixels at 1280 wide, a usual window, from its
 * stylesheet (`.caption`); a video scales it with its width.
 */
const CAPTION = {
  reference: 1280,
  size: 17,
  leading: 1.4,
  maxWidth: 860,
  padX: 12,
  padY: 4,
  radius: 7,
  /** From the bottom, as a fraction of the picture's height. */
  bottom: 0.045,
  scrim: "#0e0e0e",
  scrimOpacity: 0.72,
  ink: "#ececec",
  /** The words not yet said. */
  dimOpacity: 0.62,
} as const;

/** A caption's text as wrapped, centered lines of positioned words. */
interface CaptionLayout {
  readonly box: { x: number; y: number; width: number; height: number };
  /** Each whitespace-separated piece: where it starts in the text, and its outline. */
  readonly pieces: readonly { start: number; d: string }[];
  /** Where each word of the line starts in the text, as anchors count words. */
  readonly words: readonly number[];
}

/**
 * Draws the caption into the picture as the viewer does: a dark,
 * rounded band near the bottom, the line's words lit as they are said.
 * Text is shaped into outlines like every other piece of text, so the
 * rasterizer needs no fonts.
 */
export class CaptionPainter {
  readonly #shaper: Shaper;
  readonly #width: number;
  readonly #layouts = new Map<string, CaptionLayout>();

  constructor(shaper: Shaper, width: number) {
    this.#shaper = shaper;
    this.#width = width;
  }

  /** The caption as SVG elements to add to a frame, or "" for none. */
  draw(caption: PlayFrame["caption"], marks?: readonly number[]): string {
    if (caption === null || caption.text.trim() === "") {
      return "";
    }
    // The line's footnote marks follow its words, and stay unlit, since
    // speech never reaches them: quieter than the words, as in the viewer.
    const text =
      marks === undefined || marks.length === 0
        ? caption.text
        : `${caption.text} ${footnoteText(marks)}`;
    let layout = this.#layouts.get(text);
    if (layout === undefined) {
      layout = this.#layout(text);
      this.#layouts.set(text, layout);
    }
    // A piece is lit once its first word has begun, so a dash or a
    // piece of two words ("input/output") lights as speech reaches it.
    const now = layout.words[caption.word] ?? 0;
    const lit: string[] = [];
    const dim: string[] = [];
    for (const piece of layout.pieces) {
      (piece.start <= now ? lit : dim).push(piece.d);
    }
    const s = this.#width / CAPTION.reference;
    const { box } = layout;
    const parts = [
      `<rect x="${r(box.x)}" y="${r(box.y)}" width="${r(box.width)}" height="${r(box.height)}" rx="${r(CAPTION.radius * s)}" fill="${CAPTION.scrim}" fill-opacity="${CAPTION.scrimOpacity}"/>`,
    ];
    if (lit.length > 0) {
      parts.push(`<path d="${lit.join("")}" fill="${CAPTION.ink}"/>`);
    }
    if (dim.length > 0) {
      parts.push(
        `<path d="${dim.join("")}" fill="${CAPTION.ink}" fill-opacity="${CAPTION.dimOpacity}"/>`,
      );
    }
    return parts.join("");
  }

  #layout(text: string): CaptionLayout {
    const s = this.#width / CAPTION.reference;
    const height = videoHeight(this.#width);
    const size = CAPTION.size * s;
    const shape = (t: string) =>
      this.#shaper.text(t, {
        size,
        font: "sans",
        weight: "regular",
        italic: false,
        leading: 1,
        align: "left",
      });
    const space = shape("a a").box.x1 - 2 * shape("a").box.x1;
    // Which way each character runs, by its offset in the text: a line
    // in Hebrew or Arabic sets its words right to left, as the viewer's
    // caption does, and each word is shaped whole, in its own direction.
    const chars = Array.from(text);
    const levels = bidiLevels(chars);
    const levelOf = new Map<number, number>();
    let offset = 0;
    chars.forEach((ch, i) => {
      levelOf.set(offset, levels[i]!);
      offset += ch.length;
    });
    const pieces = [...text.matchAll(/\S+/g)].map((m) => {
      const shaped = shape(m[0]);
      return {
        start: m.index,
        shaped,
        width: shaped.box.x1 - shaped.box.x0,
        level: levelOf.get(m.index) ?? 0,
        gapLevel: levelOf.get(m.index - 1) ?? 0,
      };
    });
    // Wrapped greedily within the band's width, less its padding, as a
    // browser wraps the caption.
    const maxText =
      Math.min(CAPTION.maxWidth * s, 0.88 * this.#width) - 2 * CAPTION.padX * s;
    const lines: { pieces: typeof pieces; width: number }[] = [];
    for (const piece of pieces) {
      const line = lines.at(-1);
      if (line !== undefined && line.width + space + piece.width <= maxText) {
        line.pieces.push(piece);
        line.width += space + piece.width;
      } else {
        lines.push({ pieces: [piece], width: piece.width });
      }
    }
    const lineHeight = size * CAPTION.leading;
    const widest = Math.max(...lines.map((l) => l.width));
    const box = {
      width: widest + 2 * CAPTION.padX * s,
      height: lines.length * lineHeight + 2 * CAPTION.padY * s,
      x: 0,
      y: 0,
    };
    box.x = (this.#width - box.width) / 2;
    box.y = height * (1 - CAPTION.bottom) - box.height;
    // The baseline sits as in a CSS line box: the leading split evenly
    // above and below the face's ascent and descent.
    const metrics = shape("H").box;
    const halfLeading = (lineHeight - (metrics.y1 - metrics.y0)) / 2;
    const out: { start: number; d: string }[] = [];
    lines.forEach((line, row) => {
      const baseline =
        box.y + CAPTION.padY * s + row * lineHeight + halfLeading + metrics.y1;
      let x = (this.#width - line.width) / 2;
      // The words in the order they are seen, and the spaces between
      // them at the level each space is at.
      const items = line.pieces.flatMap((piece, i) =>
        i === 0
          ? [{ piece, level: piece.level }]
          : [
              { piece: null, level: piece.gapLevel },
              { piece, level: piece.level },
            ],
      );
      for (const index of visualOrder(items.map((item) => item.level))) {
        const piece = items[index]!.piece;
        if (piece === null) {
          x += space;
          continue;
        }
        // Shaped glyphs are y-up from the baseline; the picture is y-down.
        const d = piece.shaped.glyphs
          .map((g) =>
            paths.toSvgPath(
              paths.transformPath(g.path, [
                1,
                0,
                0,
                -1,
                x - piece.shaped.box.x0,
                baseline,
              ]),
              2,
            ),
          )
          .join("");
        out.push({ start: piece.start, d });
        x += piece.width;
      }
    });
    return {
      box,
      pieces: out,
      words: wordsOf(text).map((w) => w.start),
    };
  }
}

function r(v: number): number {
  return Math.round(v * 100) / 100;
}
