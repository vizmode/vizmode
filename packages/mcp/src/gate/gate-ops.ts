/**
 * The gate's work (gate.ts): slots handed out first come, first served,
 * under the account's limit, taken back when returned or overdue, and
 * paused after a refusal. One Gate per VoiceDomain, in its memory.
 */

import type { Grant, SpeechOutcome, Status } from "./gate.ts";
import {
  BACKOFF_MS,
  EXTERNAL_MS,
  MAX_BACKOFF_MS,
  SLOT_MS,
  WAIT_MS,
} from "./gate.ts";

interface Waiter {
  readonly since: number;
  /** Arrival order, after `since`, so equal times keep theirs. */
  readonly n: number;
  readonly grant: (slot: string | null) => void;
}

interface Slot {
  readonly expiresAt: number;
  /** The most slots held at once while this one was: the gate's own share of ElevenLabs' count. */
  most: number;
}

export interface GateOptions {
  /** The limit until ElevenLabs says the account's. */
  readonly limit: number;
  readonly now?: () => number;
  readonly slotMs?: number;
}

export class Gate {
  #limit: number;
  readonly #now: () => number;
  readonly #slotMs: number;
  readonly #slots = new Map<string, Slot>();
  #waiters: Waiter[] = [];
  #arrivals = 0;
  #external = 0;
  #externalUntil = 0;
  #pausedUntil = 0;
  #backoff = 0;
  #most = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #timerAt = 0;

  constructor(o: GateOptions) {
    this.#limit = o.limit;
    this.#now = o.now ?? Date.now;
    this.#slotMs = o.slotMs ?? SLOT_MS;
  }

  /** The most let through at once now: the limit, less others' open requests. */
  #allowed(now: number): number {
    const external = now < this.#externalUntil ? this.#external : 0;
    return Math.max(1, this.#limit - external);
  }

  /**
   * A slot, at once if none waits before this request and there is
   * room, or once there is, within `waitMs`; null after that, and the
   * request asks again with the same `since`.
   */
  acquire(since: number, waitMs: number = WAIT_MS): Promise<Grant> {
    const now = this.#now();
    this.#expire(now);
    return new Promise<Grant>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waiter: Waiter = {
        since: Number.isFinite(since) ? Math.min(since, now) : now,
        n: this.#arrivals++,
        grant: (slot) => {
          if (timer !== undefined) {
            clearTimeout(timer);
          }
          resolve({ slot });
        },
      };
      this.#enqueue(waiter);
      this.#pump();
      if (this.#waiters.includes(waiter)) {
        timer = setTimeout(
          () => {
            const at = this.#waiters.indexOf(waiter);
            if (at >= 0) {
              this.#waiters.splice(at, 1);
              resolve({ slot: null });
            }
          },
          Math.max(0, waitMs),
        );
      }
    });
  }

  /**
   * A slot returned, with what ElevenLabs said: its limit learned, the
   * others' requests noted, and a refusal pausing every grant.
   */
  release(slot: string, outcome: SpeechOutcome): void {
    const now = this.#now();
    const held = this.#slots.get(slot);
    this.#slots.delete(slot);
    const c = outcome.concurrency;
    if (c !== undefined && Number.isInteger(c.maximum) && c.maximum >= 1) {
      this.#limit = c.maximum;
      // ElevenLabs counted the account's requests as it answered: those
      // beyond the most the gate had open meanwhile are someone else's.
      const ours = Math.max(held?.most ?? 0, this.#slots.size + 1);
      const external = Math.max(0, c.current - ours);
      if (external > 0) {
        this.#external = external;
        this.#externalUntil = now + EXTERNAL_MS;
      } else if (now >= this.#externalUntil || external < this.#external) {
        this.#external = external;
      }
    }
    if (outcome.refused) {
      this.#backoff = Math.min(
        MAX_BACKOFF_MS,
        Math.max(BACKOFF_MS, this.#backoff * 2),
      );
      const after = (outcome.retryAfter ?? 0) * 1000;
      this.#pausedUntil = Math.max(
        this.#pausedUntil,
        now + Math.max(after, this.#backoff),
      );
    } else if (held !== undefined) {
      this.#backoff = 0;
    }
    this.#pump();
  }

  status(): Status {
    const now = this.#now();
    this.#expire(now);
    return {
      allowed: this.#allowed(now),
      limit: this.#limit,
      external: now < this.#externalUntil ? this.#external : 0,
      held: this.#slots.size,
      waiting: this.#waiters.length,
      pausedUntil: this.#pausedUntil > now ? this.#pausedUntil : 0,
      most: this.#most,
    };
  }

  /** In line by when the line first asked, then by arrival. */
  #enqueue(w: Waiter): void {
    let at = this.#waiters.length;
    while (at > 0) {
      const before = this.#waiters[at - 1]!;
      if (
        before.since < w.since ||
        (before.since === w.since && before.n < w.n)
      ) {
        break;
      }
      at--;
    }
    this.#waiters.splice(at, 0, w);
  }

  /** Takes back slots held past their time. */
  #expire(now: number): void {
    for (const [id, s] of this.#slots) {
      if (s.expiresAt <= now) {
        this.#slots.delete(id);
      }
    }
  }

  /** Grants slots to the head of the line while there is room. */
  #pump(): void {
    const now = this.#now();
    this.#expire(now);
    while (
      this.#waiters.length > 0 &&
      now >= this.#pausedUntil &&
      this.#slots.size < this.#allowed(now)
    ) {
      const w = this.#waiters.shift()!;
      const id = crypto.randomUUID();
      this.#slots.set(id, { expiresAt: now + this.#slotMs, most: 0 });
      const size = this.#slots.size;
      for (const s of this.#slots.values()) {
        s.most = Math.max(s.most, size);
      }
      this.#most = Math.max(this.#most, size);
      w.grant(id);
    }
    this.#wake(now);
  }

  /**
   * While requests wait, wakes when a pause ends or a slot falls due,
   * whichever is first, to grant again.
   */
  #wake(now: number): void {
    if (this.#waiters.length === 0) {
      return;
    }
    let at = Number.POSITIVE_INFINITY;
    if (this.#pausedUntil > now) {
      at = this.#pausedUntil;
    } else {
      for (const s of this.#slots.values()) {
        at = Math.min(at, s.expiresAt);
      }
      if (now < this.#externalUntil) {
        at = Math.min(at, this.#externalUntil);
      }
    }
    if (!Number.isFinite(at)) {
      return;
    }
    if (this.#timer !== undefined && this.#timerAt <= at) {
      return;
    }
    if (this.#timer !== undefined) {
      clearTimeout(this.#timer);
    }
    this.#timerAt = at;
    this.#timer = setTimeout(
      () => {
        this.#timer = undefined;
        this.#pump();
      },
      Math.max(0, at - now),
    );
  }
}
