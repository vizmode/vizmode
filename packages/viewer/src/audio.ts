/**
 * Narration on Web Audio. Each line's audio is decoded once and
 * scheduled on the AudioContext's clock, which is also the clock the
 * picture follows, so voice and motion cannot drift apart.
 *
 * There is no fallback voice. A line without audio is shown as a
 * caption on its estimated timing, in silence.
 */

export interface ScheduledLine {
  readonly start: number;
  readonly audio: string | undefined;
}

export class Narration {
  readonly #ctx = new AudioContext();
  readonly #buffers = new Map<string, Promise<AudioBuffer | null>>();
  #sources: AudioBufferSourceNode[] = [];
  #muted = false;

  /** Browsers start audio suspended until the page gets a click. */
  get locked(): boolean {
    return this.#ctx.state !== "running";
  }

  async unlock(): Promise<void> {
    await this.#ctx.resume();
  }

  get muted(): boolean {
    return this.#muted;
  }

  set muted(value: boolean) {
    this.#muted = value;
    if (value) {
      this.stop();
    }
  }

  /** Seconds on the audio clock. */
  now(): number {
    return this.#ctx.currentTime;
  }

  /** Starts fetching and decoding a line's audio. */
  load(url: string): Promise<AudioBuffer | null> {
    let p = this.#buffers.get(url);
    if (p === undefined) {
      p = fetch(url)
        .then((r) =>
          r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))),
        )
        .then((bytes) => this.#ctx.decodeAudioData(bytes))
        .catch(() => null);
      this.#buffers.set(url, p);
    }
    return p;
  }

  /** Whether a line's audio has finished decoding. */
  async ready(urls: readonly string[]): Promise<boolean> {
    const buffers = await Promise.all(urls.map((u) => this.load(u)));
    return buffers.every((b) => b !== null);
  }

  /**
   * Plays a chapter's lines as if it started at audio time `origin`, so
   * the line at chapter time `t` plays at `origin + t`. Lines already
   * under way start part-way through.
   */
  async play(
    lines: readonly { start: number; url: string | undefined }[],
    origin: number,
  ): Promise<void> {
    this.stop();
    if (this.#muted) {
      return;
    }
    const sources: AudioBufferSourceNode[] = [];
    this.#sources = sources;
    for (const line of lines) {
      if (line.url === undefined) {
        continue;
      }
      const buffer = await this.load(line.url);
      if (buffer === null || this.#sources !== sources) {
        continue;
      }
      const at = origin + line.start;
      const now = this.#ctx.currentTime;
      const offset = Math.max(0, now - at);
      if (offset >= buffer.duration) {
        continue;
      }
      const src = this.#ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.#ctx.destination);
      src.start(Math.max(now, at), offset);
      sources.push(src);
    }
  }

  stop(): void {
    for (const s of this.#sources) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
    }
    this.#sources = [];
  }
}
