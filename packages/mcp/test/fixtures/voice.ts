/**
 * A Worker beside vizmode-mcp bound to its VoiceDomain, as a story is,
 * for the gate's tests (voice-gate.test.ts): it plays stories asking
 * the gate for slots, a fake of ElevenLabs answering them with its
 * concurrency headers, and the gate's round trips timed. Each request
 * names the VoiceDomain it uses, so the tests don't share one; `voice`
 * is the one stories use.
 *
 *   POST /status    {name}                       the gate's Status
 *   POST /acquire   {name, since?, waitMs?}      a Grant
 *   POST /release   {name, slot, outcome}        {}
 *   POST /fifo      {name}                       the order slots were granted in
 *   POST /stories   {name, stories, lines, ms, maximum}
 *                   stories speaking at once through the gate, against a
 *                   fake ElevenLabs that allows `maximum` at once and
 *                   refuses past it with 429: {spoken, refused, most}
 *   POST /latency   {n}                          round trips through the
 *                                                stories' own client, timed
 */

import type { SpeechOutcome } from "@vizmode/core/hosted";
import type { VoiceDomain } from "../../src/voice/voice-domain.ts";
import { voiceGate } from "../../src/voice/voice-client.ts";

interface Env {
  readonly VoiceDomain: DurableObjectNamespace<VoiceDomain>;
}

interface Body {
  readonly name?: string;
  readonly since?: number;
  readonly waitMs?: number;
  readonly slot?: string;
  readonly outcome?: SpeechOutcome;
  readonly stories?: number;
  readonly lines?: number;
  readonly ms?: number;
  readonly maximum?: number;
  readonly n?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A copy of an RPC answer, the answer disposed. */
function plain<T>(answer: T): T {
  const copy = JSON.parse(JSON.stringify(answer)) as T;
  (answer as Partial<Disposable>)[Symbol.dispose]?.();
  return copy;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;
    const body = await request.json<Body>();
    const stub = env.VoiceDomain.get(
      env.VoiceDomain.idFromName(body.name ?? "voice"),
    );
    switch (path) {
      case "/status":
        return Response.json(plain(await stub.gateStatus()));
      case "/acquire":
        return Response.json(
          plain(await stub.acquire(body.since ?? Date.now(), body.waitMs)),
        );
      case "/release":
        await stub.release(body.slot!, body.outcome!);
        return Response.json({});
      case "/fifo": {
        // One slot at once, held; then three ask: the second asked
        // earliest (a retry keeping its place), the third at the same
        // time as the first, after it.
        const held = plain(await stub.acquire(Date.now()));
        await stub.release(held.slot!, {
          refused: false,
          concurrency: { current: 1, maximum: 1 },
        });
        const first = plain(await stub.acquire(Date.now()));
        const order: string[] = [];
        const ask = (label: string, since: number) =>
          stub.acquire(since).then(async (g) => {
            const slot = plain(g).slot;
            order.push(label);
            await sleep(20);
            await stub.release(slot!, { refused: false });
          });
        const t = Date.now();
        const asks = [ask("late", t)];
        await sleep(30);
        asks.push(ask("retried", t - 60_000));
        await sleep(30);
        asks.push(ask("late, after", t));
        await sleep(30);
        await stub.release(first.slot!, { refused: false });
        await Promise.all(asks);
        return Response.json({ order });
      }
      case "/stories": {
        const maximum = body.maximum ?? 4;
        let open = 0;
        let most = 0;
        let refused = 0;
        let spoken = 0;
        // A line asks until it is spoken, keeping its place, as
        // queuedSpeech's retries do.
        const line = async () => {
          const since = Date.now();
          while (true) {
            const slot = plain(await stub.acquire(since)).slot;
            if (slot === null) {
              continue;
            }
            open++;
            if (open > maximum) {
              refused++;
              const current = open;
              open--;
              await stub.release(slot, {
                refused: true,
                concurrency: { current, maximum },
              });
              continue;
            }
            most = Math.max(most, open);
            await sleep((body.ms ?? 20) * (0.5 + Math.random()));
            const current = open;
            open--;
            spoken++;
            await stub.release(slot, {
              refused: false,
              concurrency: { current, maximum },
            });
            return;
          }
        };
        const story = async () => {
          for (let i = 0; i < (body.lines ?? 5); i++) {
            await line();
          }
        };
        await Promise.all(
          Array.from({ length: body.stories ?? 10 }, () => story()),
        );
        return Response.json({ spoken, refused, most });
      }
      case "/latency": {
        // Through the stories' own client (voice-client.ts), to the one
        // VoiceDomain they use: an acquire as a line waits on it, and
        // the release, which a line doesn't wait on, awaited here.
        // Workers' clocks are coarse and move only across I/O, so each
        // is timed over all n, and given as the mean, with the slowest.
        const n = body.n ?? 100;
        const gate = voiceGate(env);
        let slowest = 0;
        const a0 = Date.now();
        for (let i = 0; i < n; i++) {
          const t0 = Date.now();
          const slot = await gate.acquire(Date.now());
          slowest = Math.max(slowest, Date.now() - t0);
          slot.release({ refused: false });
        }
        const acquireMs = (Date.now() - a0) / n;
        // A slot taken and returned, each awaited: the whole round trip.
        const b0 = Date.now();
        for (let i = 0; i < n; i++) {
          const g = plain(await stub.acquire(Date.now()));
          await stub.release(g.slot!, { refused: false });
        }
        const bothMs = (Date.now() - b0) / n;
        return Response.json({ acquireMs, bothMs, slowest });
      }
    }
    return new Response("no such route", { status: 404 });
  },
};
