/**
 * The billing audit's daily run (vizmode-auth's audit/audit.ts), from
 * this Worker's schedule (`triggers.crons` in wrangler.jsonc) or
 * `review audit run`. vizmode-auth keeps the ledgers, the log, the
 * anchor and Stripe's side; this Worker holds the ElevenLabs key, so it
 * reads what ElevenLabs billed for the day reconciled and passes it on.
 * Nothing found is acted on.
 */

import type * as Audit from "@vizmode/auth/audit";
import { dayStart, reconciledDay } from "@vizmode/auth/audit";
import { ELEVENLABS_URL } from "@vizmode/core/hosted";

/**
 * The characters ElevenLabs billed the account on a UTC day, read from
 * `GET /v1/usage/character-stats` with `metric=tts_characters`, the
 * whole workspace's, by day (elevenlabs.io/docs/api-reference/legacy/
 * usage/get). That endpoint is marked deprecated in favor of
 * `POST /v1/workspace/analytics/query/usage-by-product-over-time`,
 * which answers credits, not characters, in columns its reference
 * doesn't name (notebooks/costs.md, "A tamper-evident audit trail"):
 * the ledger counts characters, so this reads the one that says them.
 * A failure is said, never a discrepancy.
 */
export async function voiceBilled(
  apiKey: string | undefined,
  day: string,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): Promise<Audit.VoiceBilled> {
  if (apiKey === undefined || apiKey === "") {
    return { day, chars: null, error: "no ElevenLabs key here" };
  }
  const start = dayStart(day);
  const query = new URLSearchParams({
    start_unix: String(start),
    // "To include the last day of the window, the timestamp should be
    // at 23:59:59 of that day."
    end_unix: String(start + 86_400_000 - 1000),
    include_workspace_metrics: "true",
    breakdown_type: "none",
    aggregation_interval: "day",
    metric: "tts_characters",
  });
  let res: Response;
  try {
    res = await fetcher(
      `${ELEVENLABS_URL}/v1/usage/character-stats?${query.toString()}`,
      { headers: { "xi-api-key": apiKey } },
    );
  } catch (err) {
    return {
      day,
      chars: null,
      error: `unreachable: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  if (!res.ok) {
    await res.body?.cancel();
    return { day, chars: null, error: `ElevenLabs answered ${res.status}` };
  }
  const body = (await res.json().catch(() => null)) as {
    time?: unknown;
    usage?: unknown;
  } | null;
  const time = Array.isArray(body?.time) ? (body.time as unknown[]) : null;
  const usage =
    typeof body?.usage === "object" && body.usage !== null
      ? (body.usage as Record<string, unknown>)
      : null;
  if (time === null || usage === null) {
    return { day, chars: null, error: "not a usage answer" };
  }
  // The day's bucket, wherever the axis puts it: "unix timestamps for
  // each day", in seconds or milliseconds; every breakdown summed.
  let chars = 0;
  time.forEach((t, i) => {
    const ms = typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : NaN;
    if (ms >= start && ms < start + 86_400_000) {
      for (const series of Object.values(usage)) {
        const v: unknown = Array.isArray(series) ? series[i] : undefined;
        chars += typeof v === "number" && Number.isFinite(v) ? v : 0;
      }
    }
  });
  return { day, chars: Math.round(chars), error: null };
}

/** What the daily run needs of this Worker's Env. */
interface DailyEnv {
  readonly ELEVENLABS_API_KEY?: string | undefined;
  /** vizmode-auth's AuthRpc, as far as the run asks it. */
  readonly AUTH: {
    auditDaily(voice: Audit.VoiceBilled | null): Promise<Audit.Run[]>;
  };
}

/** The daily run: ElevenLabs read here, the rest in vizmode-auth. */
export async function dailyAudit(
  env: DailyEnv,
  now: number,
  fetcher?: typeof fetch,
): Promise<Audit.Run[]> {
  const voice = await voiceBilled(
    env.ELEVENLABS_API_KEY,
    reconciledDay(now),
    fetcher,
  );
  return env.AUTH.auditDaily(voice);
}
