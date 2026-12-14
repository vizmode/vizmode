/**
 * The gallery's review, by hand, until the review agent (#103) does it:
 *
 *     pnpm --filter @vizmode/mcp review [list] [--state in-review] [--limit 50] [--cursor <next>] [--json]
 *         a page of the submissions in a state (in-review, held,
 *         published, declined), oldest first, 50 unless --limit says
 *         (at most 200); a last line `more: …` gives the command for
 *         the next page, whose cursor names the last one shown. With
 *         --json, {"submissions": [...], "next": cursor or null}.
 *         A published story whose author submitted it again with
 *         anything the public sees changed is listed as a change, with
 *         what it changes; the gallery shows the version approved
 *         before until the change is approved.
 *     pnpm --filter @vizmode/mcp review show <id> [--story] [--frames] [--json]
 *         one submission: its card, its sources and every line it says;
 *         for a change, what it changes; then the review agent's latest
 *         verdict (each standard's finding and evidence, its cost) and
 *         every decision on it. --frames downloads the pictures the
 *         agent saw into a new temporary folder.
 *     pnpm --filter @vizmode/mcp review rerun <id> --yes
 *         asks the review agent again, as after a change of standards;
 *         it costs what a review costs, and reuses no earlier verdict
 *     pnpm --filter @vizmode/mcp review agent [--disagreements] [--json]
 *         the agent's mode, model, this month's spend against the
 *         ceiling, reviews waiting, and agreement with your decisions;
 *         --disagreements lists each of your decisions (90 days) that
 *         differs from its verdict on the same revision, by gallery id
 *     pnpm --filter @vizmode/mcp review agent mode off|shadow|assist|auto --yes
 *         off: the agent never runs. shadow (the default): it records
 *         verdicts and changes nothing. assist: it may hold or
 *         decline, never approve. auto: it decides, approving only
 *         when every check passes. assist and auto need the key.
 *     pnpm --filter @vizmode/mcp review agent ceiling <dollars> --yes
 *         the most it may spend in a month; past it, stories are held
 *     pnpm --filter @vizmode/mcp review agent withdrawn <gallery id…> --yes
 *         marks your declines of these as withdrawn, judging nothing
 *         of their content, as `decline --withdrawn` does, so agreement
 *         leaves them out: for declines made before that flag was
 *     pnpm --filter @vizmode/mcp review page <id> [--story] [-o story.html]
 *         its page as review sees it, to open in a browser; without -o,
 *         into a new temporary folder
 *     pnpm --filter @vizmode/mcp review approve <id> [--story] --yes
 *     pnpm --filter @vizmode/mcp review hold <id> [--story] --reason "…" --yes
 *     pnpm --filter @vizmode/mcp review decline <id> [--story] [--withdrawn] --reason "…" --yes
 *         a decision; a reason, required to hold or decline, is
 *         written for the story's author, who reads it on the site.
 *         --withdrawn says a decline judges nothing of the content, as
 *         a duplicate's taken out for its replacement, so the agent's
 *         agreement leaves it out.
 *         Each is on the change waiting on a published story while one
 *         waits (in review or held), else on the story; --story says
 *         the published story itself, as to take it out of the gallery,
 *         which drops its change too. One submitted a moment ago is
 *         decided once its story has kept it for review, waiting up to
 *         two minutes.
 *     pnpm --filter @vizmode/mcp review series [list] [--state in-review] [--json]
 *     pnpm --filter @vizmode/mcp review series show <page> [--json]
 *     pnpm --filter @vizmode/mcp review series create --title "…" --description "…"
 *             [--category <id>] [--cover <gallery id>] <gallery ids in order…> --yes
 *     pnpm --filter @vizmode/mcp review series order <page> <gallery ids in order…> --yes
 *     pnpm --filter @vizmode/mcp review series words <page> [--title "…"] [--description "…"] --yes
 *     pnpm --filter @vizmode/mcp review series delete <page> --yes
 *         series (scripts/review-series.ts): those in review, one with
 *         its stories, and the curated studio's own, made of its
 *         imported stories by their gallery ids, in order, and sent to
 *         review; `order` gives its whole list from then on; `words`
 *         sends a new title or description to review, the gallery
 *         keeping the approved words until they are approved. A series
 *         is approved, held or declined as a story is, by its page's
 *         id (`review approve <page> --yes`; with --story, on the series
 *         itself rather than new words waiting on it). `list` lists
 *         series in the state after the stories.
 *     pnpm --filter @vizmode/mcp review import <session> [--category id]
 *             [--license by|by-sa|by-nc|by-nc-sa|cc0] [--credit "…"] [--again] --yes
 *         a story on this computer (~/.vizmode/sessions/<session>, or
 *         under VIZMODE_HOME), with its narration and pictures, into
 *         the service's curated studio and its review, as any story
 *         submitted; approve publishes it. Its category is the
 *         session's own unless --category says one. It is published
 *         under CC BY 4.0 credited to VizMode unless --license and
 *         --credit say otherwise; a session copied from a published
 *         story follows that story's license. A title imported before
 *         is refused unless --again.
 *     pnpm --filter @vizmode/mcp review import <session> --into <gallery id>
 *             [--category id] [--license id] [--credit "…"] (--dry-run | --yes)
 *         a story on this computer as the new revision of a curated
 *         story already imported, by its gallery id: the same story,
 *         page and gallery id, so its votes, views, series and links
 *         stay. It goes to review as a change, as a person's published
 *         story does: the gallery and its page show the approved
 *         version until `review approve <gallery id> --yes`. Its
 *         category, license and credit stay unless the flags change
 *         them. --dry-run says what would change (beats, title,
 *         description, lines voiced, category, license) and writes
 *         nothing. A story not of the curated studio is refused.
 *     pnpm --filter @vizmode/mcp review shelve <gallery id | series page> <category> (--dry-run | --yes)
 *         a published story or series moved to another of the gallery's
 *         shelves, at once, as its owner would move it; a series moves
 *         each of its stories so.
 *     pnpm --filter @vizmode/mcp review assets [status] [--json]
 *     pnpm --filter @vizmode/mcp review assets backfill --yes
 *     pnpm --filter @vizmode/mcp review assets seal [--no-backfill] --yes
 *         the asset registry, which lets a deleted story's narration
 *         and pictures go when no other story holds them
 *         (src/asset/asset.ts): its counts; the backfill, in which
 *         every story made before it says what it holds, listed
 *         through Cloudflare's API with the wrangler login; and the
 *         seal, run once after deploying it, which runs the backfill
 *         and, only if it reached every story, seals the registry and
 *         deletes every asset no story holds. --no-backfill only where
 *         every story was made after the registry, as on a new stack.
 *     pnpm --filter @vizmode/mcp review promo [list] [--json]
 *     pnpm --filter @vizmode/mcp review promo create <CODE> (--minutes <n> [--expire-days <d>]
 *             | --percent <p> | --off <dollars>) --uses <n> [--per-account <n>]
 *             [--starts <date>] [--ends <date>] [--work] [--note "…"] --yes
 *     pnpm --filter @vizmode/mcp review promo show <CODE> [--json]
 *     pnpm --filter @vizmode/mcp review promo pause|resume <CODE> --yes
 *     pnpm --filter @vizmode/mcp review promo change <CODE> [--ends <date>|never] [--uses <n>] --yes
 *         promo codes (scripts/review-promo.ts): free voice minutes, or
 *         a percent or an amount off one pack, made only here, in
 *         production storage, never in the repository. Each may be used
 *         --uses times in all, --per-account times by one account (1
 *         unless said), from the start of its --starts day through its
 *         --ends day (UTC), by work accounts only with --work. `show`
 *         lists each use with the account's handle.
 *     pnpm --filter @vizmode/mcp review issuer [list] [--json]
 *     pnpm --filter @vizmode/mcp review issuer add <issuer-url> --name "…" [--tenant <id>] --yes
 *     pnpm --filter @vizmode/mcp review issuer remove <issuer-url> --yes
 *         auto-connect's trusted issuers (vizmode-auth's ema/): an
 *         organization's identity provider, whose members' identity
 *         assertions are trusted only once it is registered here. Any
 *         Claude-issued identity (https://identity.anthropic.com/
 *         issuers/<id>) is trusted without registering; registering one
 *         names its organization, and with --tenant requires the tenant
 *         ID its admin entered in Claude as each assertion's aud_tenant.
 *         The URL is written exactly as its assertions' iss names it.
 *         Removing one also forgets its proof (`issuer prove`), with
 *         whom its code was given to; a block stays.
 *     pnpm --filter @vizmode/mcp review issuer show <issuer-url> [--json]
 *     pnpm --filter @vizmode/mcp review issuer block|unblock <issuer-url> --yes
 *     pnpm --filter @vizmode/mcp review issuer prove <issuer-url> --contact "…" --yes
 *     pnpm --filter @vizmode/mcp review issuer members <issuer-url> [--json]
 *         an organization's work accounts (PLAN.md, "Work accounts on
 *         the website"): blocked, so its assertions and sign-in links
 *         are refused and its members are signed out of the site; a
 *         one-time code for whoever asks to administer its connection,
 *         to enter as the Tenant ID in Claude's auto-connect setup,
 *         which its next assertion proves; and, once proven, its
 *         accounts with their email, when made and last used, and their
 *         stories and shared links, for that admin.
 *     pnpm --filter @vizmode/mcp review member find <email> [--json]
 *     pnpm --filter @vizmode/mcp review member delete <person> --yes
 *     pnpm --filter @vizmode/mcp review member retention --yes
 *         the accounts auto-connect made: found by email, as a member
 *         asks by writing in, and deleted, everything of theirs, as the
 *         Account page deletes a signed-in person's. Only those accounts:
 *         a person who signs in with Google or GitHub deletes their own.
 *         Each is deleted on its own 180 days after its last use;
 *         `retention`, run once after the deploy that began that, sets
 *         it for the accounts made before.
 *     pnpm --filter @vizmode/mcp review feedback [list] [--state new] [--limit 50] [--cursor <next>] [--json]
 *         a page of the feedback reports Claude filed, in a state (new,
 *         acknowledged, escalated), oldest filed first, each with its
 *         message; `more: …` gives the next page's command, as list's
 *     pnpm --filter @vizmode/mcp review feedback show <id> [--json]
 *     pnpm --filter @vizmode/mcp review feedback ack <id> --yes [--json]
 *     pnpm --filter @vizmode/mcp review feedback clear <id>
 *             (--issue <url> | --dismissed "…" | --escalated "…") [--resolve] --yes [--json]
 *         triage (src/feedback/feedback-ops.ts): a report taken up, and
 *         cleared with its disposition, which deletes its message and
 *         keeps a record of the disposition without it; an escalated
 *         report keeps its message until it is cleared with --resolve.
 *         Exits 1, saying where the report stands, when it has gone
 *         past the step (another run took it) or does not exist.
 *     pnpm --filter @vizmode/mcp review feedback dispositions [--limit 50] [--cursor <next>] [--json]
 *         the records of reports cleared or escalated, newest first
 *     pnpm --filter @vizmode/mcp review feedback backfill --yes
 *         indexes every report R2 holds that the index lacks, page by
 *         page, and deletes each record triage kept in R2 before the
 *         index once the index holds it; run once after deploying the
 *         index, and safe to run again at any time
 *     pnpm --filter @vizmode/mcp review reads [status] [--json]
 *     pnpm --filter @vizmode/mcp review reads backfill --yes
 *     pnpm --filter @vizmode/mcp review reads verify [--json]
 *         the read model (scripts/review-reads.ts), the global D1 the
 *         site reads, which the PublicDomain mirrors: what waits in its
 *         outbox; the backfill, which writes every entity of both sides
 *         as the PublicDomain holds it, safe to run again at any time;
 *         and the verification, which compares the two and exits 1 on
 *         any difference
 *     pnpm --filter @vizmode/mcp review stats [--active] [--json]
 *     pnpm --filter @vizmode/mcp review stats backfill --yes
 *     pnpm --filter @vizmode/mcp review stats --help
 *         the census (scripts/review-stats.ts): bare totals of accounts,
 *         stories, series, narration, exports and the queues, never
 *         whose; --active adds how many people were active in the last
 *         7 days, read from each person's record. The backfill, run once
 *         after deploying the census and safe to run again, has every
 *         person's and studio's record tell it what it lacks; until then
 *         its totals are lower bounds, marked ≥. --help says what each
 *         number counts.
 *     pnpm --filter @vizmode/mcp review audit [--log-only] [--json]
 *     pnpm --filter @vizmode/mcp review audit run --yes
 *     pnpm --filter @vizmode/mcp review audit tell --yes
 *         the billing audit trail (scripts/review-audit.ts): the log of
 *         every ledger entry verified end to end, every person's own
 *         chain against it (unless --log-only; production only), the
 *         anchors in the locked bucket checked against it, the daily
 *         runs, and the discrepancies reconciliation with Stripe and
 *         ElevenLabs recorded; exits 1 when anything fails to verify.
 *         `run` makes the daily run now.
 *     pnpm --filter @vizmode/mcp review posters [status] [--json]
 *     pnpm --filter @vizmode/mcp review posters backfill (--dry-run | --yes) [--json]
 *         the posters of revisions kept for the gallery or for a link
 *         (scripts/review-posters.ts): how many have both, dark and
 *         light, and each that lacks one; the backfill draws each look
 *         a revision lacks from its own content and keeps it, leaving
 *         alone every revision that has both
 *
 * It speaks to vizmode-mcp's review routes (src/review/review-api.ts):
 * production's, or with --local the local stack's (or --origin's),
 * with the maintainer's token from VIZMODE_REVIEW_TOKEN or, for
 * production, <private folder> The token is the
 * Worker's VIZMODE_REVIEW_TOKEN secret; nothing is reachable without it.
 * Writes need --yes. Exits 1 when a request is refused, 2 on usage.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { Family } from "@vizmode/auth/census";
import { CATEGORY_IDS, isCategoryId } from "@vizmode/core/categories";
import {
  LICENSE_IDS,
  creditOf,
  isLicenseId,
  licenseOf,
  readStoryLicense,
} from "@vizmode/core/licenses";
import { standardLabel } from "@vizmode/core/standards";
import { publicStory, transferKeys } from "@vizmode/core";
import {
  FileStore,
  describeDisposition,
  formatView,
  sessionsDir,
} from "@vizmode/host-local";
import type * as Feedback from "../src/feedback/feedback.ts";
import { LISTED, REPORT_ID } from "../src/feedback/feedback.ts";
import { MAX_UPLOAD_BYTES } from "../src/review/review-upload.ts";
import { accountId, durableObjects, wranglerToken } from "./cloudflare-api.ts";
import { ENV, readConfig, varOf } from "./production.ts";
import type { SeriesShown } from "./review-series.ts";
import { POSTERS_USAGE, posters } from "./review-posters.ts";
import { PROMO_USAGE, promo } from "./review-promo.ts";
import { SERIES_USAGE, series, seriesLine } from "./review-series.ts";
import { READS_USAGE, reads } from "./review-reads.ts";
import { STATS_USAGE, stats } from "./review-stats.ts";
import { AUDIT_USAGE, audit } from "./review-audit.ts";

/** A submission as the routes answer (publication-ops.ts's Submission). */
export interface Submission {
  readonly storyId: string;
  readonly galleryId: string;
  readonly state: string;
  readonly category: string;
  readonly submittedAt: string;
  readonly publishedAt: string | null;
  readonly reason: string | null;
  /** Its license and the name it credits; null on rows from before. */
  readonly license: {
    readonly id: string;
    readonly version: string;
    readonly credit: string;
  } | null;
  readonly author: string;
  readonly revision: string;
  /**
   * Whether its snapshot is kept, so review can read and decide on it:
   * false for a moment after it is submitted, and on one its story
   * could not keep (held); absent from services before.
   */
  readonly prepared?: boolean;
  /**
   * Whether it is the story's own submission or the change waiting on
   * its published version; absent from services before changes.
   */
  readonly target?: "story" | "change";
  /** For a change, what it shows the public that the gallery does not. */
  readonly changed?: readonly string[];
  /** The review agent's latest verdict, as the list answers it. */
  readonly agent?: {
    readonly recommendation: string | null;
    readonly confidence: string | null;
    readonly decision: string;
    readonly applied: boolean;
    readonly flagged: readonly string[];
    readonly urgent: boolean;
    readonly injection: boolean;
    readonly failure: string | null;
  } | null;
  readonly entry: {
    readonly title: string;
    readonly description: string;
    readonly audience: string;
    readonly beats: number;
    readonly durationSeconds: number;
    readonly sources: readonly {
      readonly title: string;
      readonly by?: string;
      readonly year?: string;
      readonly url?: string;
    }[];
    readonly narration: readonly string[];
  };
}

/** A page of a state's submissions, as the list route answers. */
export interface SubmissionPage {
  readonly submissions: readonly Submission[];
  readonly next: string | null;
  /** The agent's urgent verdicts, newest first: listed before all else. */
  readonly urgent?: readonly {
    readonly galleryId: string;
    readonly decidedAt: string;
  }[];
}

export interface ReviewIo {
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>;
  readonly origin: string;
  readonly token: string;
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
  /** Where local sessions are, for import; sessionsDir() unless said. */
  readonly sessions?: string;
  /**
   * Every StoryDomain object's id, for the asset registry's backfill:
   * production's, through Cloudflare's API. A local stack has none.
   */
  readonly storyObjects?: () => Promise<string[]>;
  /**
   * Every PersonDomain's ("people") or StudioDomain's ("studios") object
   * id, for the census's backfill and `review stats --active`:
   * production's, through Cloudflare's API. A local stack has none.
   */
  readonly objects?: (family: Family) => Promise<string[]>;
  /** Waits, as after a 429; setTimeout unless said (the tests' own). */
  readonly wait?: (ms: number) => Promise<void>;
}

/** A shard's counts, as /review/assets answers (asset/asset.ts's Status). */
interface ShardStatus {
  readonly keys: number;
  readonly legacy: number;
  readonly condemned: number;
  readonly holds: number;
  readonly sealedAt: string | null;
}

const USAGE = `usage: review [list] [--state in-review|held|published|declined] [--limit 50] [--cursor <next>] [--json]
       review show <id> [--story] [--frames] [--json]
       review rerun <id> --yes
       review agent [--disagreements] [--json]
       review agent mode off|shadow|assist|auto --yes
       review agent ceiling <dollars> --yes
       review agent withdrawn <gallery id…> --yes
       review page <id> [--story] [-o story.html]
       review approve <id> [--story] --yes
       review hold <id> [--story] --reason "…" --yes
       review decline <id> [--story] [--withdrawn] --reason "…" --yes
${SERIES_USAGE}       review import <session> [--category <id>] [--license <id>] [--credit "…"] [--again] --yes
       review import <session> --into <gallery id> [--category <id>] [--license <id>] [--credit "…"] (--dry-run | --yes)
       review shelve <gallery id | series page> <category> (--dry-run | --yes)
       review assets [status] [--json]
       review assets backfill --yes
       review assets seal [--no-backfill] --yes
       review minutes <person> [--json]
       review minutes <person> --grant <minutes> [--note "…"] --yes
${PROMO_USAGE}       review issuer [list] [--json]
       review issuer add <issuer-url> --name "…" [--tenant <id>] --yes
       review issuer remove <issuer-url> --yes
       review issuer show <issuer-url> [--json]
       review issuer block|unblock <issuer-url> --yes
       review issuer prove <issuer-url> --contact "…" --yes
       review issuer members <issuer-url> [--json]
       review member find <email> [--json]
       review member delete <person> --yes
       review member retention --yes
       review feedback [list] [--state new|acknowledged|escalated] [--limit 50] [--cursor <next>] [--json]
       review feedback show <id> [--json]
       review feedback ack <id> --yes [--json]
       review feedback clear <id> (--issue <url> | --dismissed "…" | --escalated "…") [--resolve] --yes [--json]
       review feedback dispositions [--limit 50] [--cursor <next>] [--json]
       review feedback backfill --yes
${READS_USAGE}${STATS_USAGE}${AUDIT_USAGE}${POSTERS_USAGE}       (--local or --origin <url> for a local stack)
`;

/** Runs one command; answers the exit code. */
export async function runReview(
  argv: readonly string[],
  io: ReviewIo,
): Promise<number> {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (err) {
    io.err(`${(err as Error).message}\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command = "list", id] = positionals;
  const call = (route: string, init: RequestInit = {}) =>
    io.fetch(`${io.origin}/review/submissions${route}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: `Bearer ${io.token}`,
      },
    });
  const refused = async (r: Response) => {
    io.err(
      r.status === 404 && id === undefined
        ? "refused: the review routes answer 404 to a wrong token, or where VIZMODE_REVIEW_TOKEN is not set\n"
        : `refused (${r.status}): ${(await r.text()).trim()}\n`,
    );
    return 1;
  };
  if (command === "list") {
    const state = values.state ?? "in-review";
    const limit = values.limit === undefined ? undefined : Number(values.limit);
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) {
      io.err(`--limit: a whole number of submissions, such as 50\n${USAGE}`);
      return 2;
    }
    const query = new URLSearchParams({ state });
    if (values.cursor !== undefined) {
      query.set("cursor", values.cursor);
    }
    if (limit !== undefined) {
      query.set("limit", String(limit));
    }
    const r = await call(`?${query.toString()}`);
    if (!r.ok) {
      return refused(r);
    }
    const page = (await r.json()) as SubmissionPage;
    if (values.json === true) {
      io.out(`${JSON.stringify(page, null, 2)}\n`);
      return 0;
    }
    if (values.cursor === undefined && (page.urgent ?? []).length > 0) {
      io.out(
        (page.urgent ?? [])
          .map(
            (u) =>
              `URGENT: ${u.galleryId}, flagged ${u.decidedAt}; review show ${u.galleryId}\n`,
          )
          .join(""),
      );
    }
    io.out(
      page.submissions.length === 0
        ? `${values.cursor === undefined ? "none" : "no more"} ${state}\n`
        : page.submissions.map(line).join(""),
    );
    if (page.next !== null) {
      io.out(
        `more: review list --state ${state} --cursor ${page.next}${limit === undefined ? "" : ` --limit ${limit}`}\n`,
      );
    }
    // Then the series in the state, on the first page only.
    if (values.cursor === undefined) {
      const r2 = await io.fetch(
        `${io.origin}/review/series?state=${encodeURIComponent(state)}`,
        { headers: { authorization: `Bearer ${io.token}` } },
      );
      if (r2.ok) {
        const { series: listed } = (await r2.json()) as {
          series: readonly SeriesShown[];
        };
        io.out(listed.map(seriesLine).join(""));
      }
    }
    return 0;
  }
  if (command === "series") {
    return series(id, positionals.slice(2), values, io, USAGE);
  }
  if (command === "reads") {
    return reads(id, values, io, USAGE);
  }
  if (command === "stats") {
    return stats(id, values, io, USAGE);
  }
  if (command === "audit") {
    return audit(id, values, io, USAGE);
  }
  if (command === "posters") {
    return posters(id, values, io, USAGE);
  }
  if (command === "import") {
    return importSession(id, values, io);
  }
  if (command === "shelve") {
    return shelve(id, positionals[2], values, io);
  }
  if (command === "assets") {
    return assets(id, values, io);
  }
  if (command === "minutes") {
    return minutes(id, values, io);
  }
  if (command === "promo") {
    return promo(id, positionals[2], values, io, USAGE);
  }
  if (command === "issuer") {
    return issuers(id, positionals[2], values, io);
  }
  if (command === "member") {
    return members(id, positionals[2], values, io);
  }
  if (command === "feedback") {
    return feedback(id, positionals[2], positionals.length > 3, values, io);
  }
  if (command === "agent") {
    return agent(id, positionals.slice(2), values, io);
  }
  if (id === undefined || !/^[\w-]{1,64}$/.test(id)) {
    io.err(`a gallery id, as list shows them\n${USAGE}`);
    return 2;
  }
  // The published story itself, not the change waiting on it.
  const target = values.story === true ? "?target=story" : "";
  if (command === "show") {
    const r = await call(`/${id}${target}`);
    if (!r.ok) {
      return refused(r);
    }
    const s = (await r.json()) as Submission;
    const v = await call(`/${id}/verdicts`);
    const verdicts = v.ok ? ((await v.json()) as VerdictsAnswer) : null;
    if (values.json === true) {
      io.out(`${JSON.stringify({ ...s, review: verdicts }, null, 2)}\n`);
      return 0;
    }
    io.out(shown(s));
    if (verdicts !== null) {
      io.out(verdictText(verdicts));
    }
    if (values.frames === true && verdicts !== null) {
      const dir = await fs.mkdtemp(
        path.join(os.tmpdir(), `vizmode-review-${id}-`),
      );
      for (const p of verdicts.pictures) {
        const f = await call(`/${id}/frames/${p.n}.png`);
        if (f.ok) {
          await fs.writeFile(
            path.join(
              dir,
              `${String(p.n).padStart(2, "0")}-${p.kind}${p.chapter === null ? "" : `-${p.chapter}`}.png`,
            ),
            new Uint8Array(await f.arrayBuffer()),
          );
        }
      }
      io.out(`frames: ${dir}\n`);
    }
    return 0;
  }
  if (command === "rerun") {
    if (values.yes !== true) {
      io.err("rerun asks the model again, which costs: add --yes\n");
      return 2;
    }
    const r = await call(`/${id}/rerun`, { method: "POST" });
    if (!r.ok) {
      return refused(r);
    }
    io.out(`asked again: ${id}; \`review show ${id}\` once it answers\n`);
    return 0;
  }
  if (command === "page") {
    const r = await call(`/${id}/play${target}`);
    if (!r.ok) {
      return refused(r);
    }
    const file =
      values.out ??
      path.join(
        await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-review-")),
        `${id}.html`,
      );
    await fs.writeFile(file, new Uint8Array(await r.arrayBuffer()));
    io.out(`${file}\n`);
    return 0;
  }
  if (command === "approve" || command === "hold" || command === "decline") {
    if (values.withdrawn === true && command !== "decline") {
      io.err(
        "--withdrawn marks a decline that judges nothing of the content\n",
      );
      return 2;
    }
    if (values.yes !== true) {
      io.err(`${command} changes the gallery: add --yes\n`);
      return 2;
    }
    const decide = () =>
      call(`/${id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          decision: command,
          ...(values.reason === undefined ? {} : { reason: values.reason }),
          ...(values.story === true ? { target: "story" } : {}),
          ...(values.withdrawn === true ? { withdrawn: true } : {}),
        }),
      });
    let r = await decide();
    // Submitted a moment ago, it is still being prepared for review
    // (409): decided as soon as it is, as the maintainer asked.
    for (let waited = 0; r.status === 409 && waited < PREPARE_WAIT_MS;) {
      if (waited === 0) {
        io.err(`${id} is being prepared for review; waiting for it…\n`);
      }
      await r.body?.cancel();
      await new Promise((done) => setTimeout(done, PREPARE_POLL_MS));
      waited += PREPARE_POLL_MS;
      r = await decide();
    }
    if (!r.ok) {
      return refused(r);
    }
    const decided = (await r.json()) as Submission | SeriesShown;
    io.out(
      "kind" in decided && decided.kind === "series"
        ? seriesLine(decided)
        : line(decided as Submission),
    );
    return 0;
  }
  io.err(USAGE);
  return 2;
}

/** How long a decision waits for a submission being prepared for review. */
const PREPARE_WAIT_MS = 120_000;
const PREPARE_POLL_MS = 250;

const OPTIONS = {
  state: { type: "string" },
  cursor: { type: "string" },
  limit: { type: "string" },
  json: { type: "boolean" },
  out: { type: "string", short: "o" },
  reason: { type: "string" },
  yes: { type: "boolean" },
  local: { type: "boolean" },
  origin: { type: "string" },
  category: { type: "string" },
  license: { type: "string" },
  credit: { type: "string" },
  again: { type: "boolean" },
  into: { type: "string" },
  "dry-run": { type: "boolean" },
  withdrawn: { type: "boolean" },
  disagreements: { type: "boolean" },
  "no-backfill": { type: "boolean" },
  grant: { type: "string" },
  note: { type: "string" },
  name: { type: "string" },
  tenant: { type: "string" },
  contact: { type: "string" },
  issue: { type: "string" },
  dismissed: { type: "string" },
  escalated: { type: "string" },
  resolve: { type: "boolean" },
  story: { type: "boolean" },
  frames: { type: "boolean" },
  title: { type: "string" },
  description: { type: "string" },
  cover: { type: "string" },
  minutes: { type: "string" },
  percent: { type: "string" },
  off: { type: "string" },
  uses: { type: "string" },
  "per-account": { type: "string" },
  "expire-days": { type: "string" },
  starts: { type: "string" },
  ends: { type: "string" },
  work: { type: "boolean" },
  active: { type: "boolean" },
  help: { type: "boolean" },
  "log-only": { type: "boolean" },
} as const;

/** An agent verdict or a decision, as the verdicts route answers. */
export interface VerdictRecord {
  readonly verdictId: number;
  readonly source: "agent" | "maintainer";
  readonly revision: string;
  readonly mode: string | null;
  readonly model: string | null;
  readonly decision: string;
  readonly applied: boolean;
  readonly reason: string | null;
  readonly holds: readonly string[];
  readonly failure: string | null;
  readonly error: string | null;
  readonly costMicros: number;
  readonly usage: {
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly cacheReadTokens: number;
  };
  readonly pictures: number;
  readonly decidedAt: number;
  /** A maintainer's decline that judged nothing of the content. */
  readonly withdrawn?: boolean;
  readonly verdict: {
    readonly recommendation: string;
    readonly confidence: string;
    readonly injection_suspected: boolean;
    readonly urgent: boolean;
    readonly maintainer_note: string;
    readonly author_reason: string;
    readonly category_fits: boolean;
    readonly suggested_category: string | null;
    readonly items: readonly {
      readonly policy: string;
      readonly finding: string;
      readonly note: string;
      readonly evidence: readonly {
        readonly where: string;
        readonly chapter: number | null;
        readonly quote: string;
      }[];
    }[];
  } | null;
}

interface VerdictsAnswer {
  readonly verdicts: readonly VerdictRecord[];
  readonly pictures: readonly {
    readonly n: number;
    readonly kind: string;
    readonly chapter: number | null;
    readonly label: string;
  }[];
}

/**
 * Text a story's author or the model wrote, made safe to print: every
 * control character shown as an escape, so nothing in it can drive the
 * terminal.
 */
export function printable(text: string): string {
  return text.replace(
    /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

function dollars(micros: number): string {
  return `$${(micros / 1_000_000).toFixed(micros < 10_000 ? 4 : 2)}`;
}

/** The agent's latest verdict in full, then every decision on the story. */
export function verdictText(a: VerdictsAnswer): string {
  const out: string[] = [];
  const agent = a.verdicts.find((v) => v.source === "agent");
  if (agent === undefined) {
    out.push("review agent: no verdict yet");
  } else {
    const v = agent.verdict;
    out.push(
      `review agent (${agent.model ?? "?"}, ${agent.mode ?? "?"} mode): ${agent.decision}${agent.applied ? "" : ", not applied"} · cost ${dollars(agent.costMicros)} · ${agent.usage.inputTokens} in (${agent.usage.cacheReadTokens} cached), ${agent.usage.outputTokens} out · ${agent.pictures} pictures`,
    );
    if (v === null) {
      out.push(
        `  failed: ${agent.failure ?? "?"}: ${printable(agent.error ?? "")}`,
      );
    } else {
      out.push(
        `  recommended ${v.recommendation} (${v.confidence})${v.urgent ? " · URGENT" : ""}${v.injection_suspected ? " · instructions to the reviewer suspected" : ""}${v.category_fits ? "" : ` · category may not fit${v.suggested_category === null ? "" : `: ${v.suggested_category}`}`}`,
      );
      for (const item of v.items.filter((i) => i.finding !== "clear")) {
        out.push(
          `  ${standardLabel(item.policy)} ${item.finding}: ${printable(item.note)}`,
        );
        for (const e of item.evidence) {
          out.push(
            `    ${e.where}${e.chapter === null ? "" : ` (chapter ${e.chapter})`}: ${printable(e.quote)}`,
          );
        }
      }
      out.push(`  note: ${printable(v.maintainer_note)}`);
    }
    if (agent.holds.length > 0) {
      out.push(`  held without asking: ${agent.holds.join(", ")}`);
    }
    if (agent.reason !== null) {
      out.push(`  the author reads: ${printable(agent.reason)}`);
    }
  }
  out.push(
    ...a.verdicts.map(
      (v) =>
        `  ${new Date(v.decidedAt).toISOString()} ${v.source}: ${v.decision}${v.source === "agent" && !v.applied ? " (not applied)" : ""}${v.withdrawn === true ? " (withdrawn: not about its content)" : ""} at ${v.revision.slice(0, 12)}`,
    ),
  );
  if (a.pictures.length > 0) {
    out.push(`  ${a.pictures.length} pictures; --frames downloads them`);
  }
  return `${out.join("\n")}\n`;
}

/** The agent's standing, as `review agent` prints it. */
interface AgentAnswer {
  readonly mode: string;
  readonly ceilingMicros: number;
  readonly configured: boolean;
  readonly model: string;
  readonly waiting: number;
  readonly spend: {
    readonly month: string;
    readonly reservedMicros: number;
    readonly spentMicros: number;
    readonly reviews: number;
  };
  readonly agreement: {
    readonly compared: number;
    readonly agreed: number;
    readonly falseApprovals: number;
    readonly falseHolds: number;
  };
}

/** `agent`: the review agent's standing, its mode and its ceiling. */
async function agent(
  sub: string | undefined,
  args: readonly string[],
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  const arg = args[0];
  const url = `${io.origin}/review/agent`;
  const headers = { authorization: `Bearer ${io.token}` };
  const refused = async (r: Response) => {
    io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
    return 1;
  };
  if (
    (sub === undefined || sub === "status") &&
    values.disagreements === true
  ) {
    const r = await io.fetch(`${url}/disagreements`, { headers });
    if (!r.ok) {
      return refused(r);
    }
    const { disagreements } = (await r.json()) as {
      disagreements: readonly Disagreement[];
    };
    if (values.json === true) {
      io.out(`${JSON.stringify(disagreements, null, 2)}\n`);
      return 0;
    }
    io.out(
      disagreements.length === 0
        ? "no decision of yours differs from the agent's (90 days)\n"
        : disagreements.map(disagreementLine).join(""),
    );
    return 0;
  }
  if (sub === undefined || sub === "status") {
    const r = await io.fetch(url, { headers });
    if (!r.ok) {
      return refused(r);
    }
    const a = (await r.json()) as AgentAnswer;
    if (values.json === true) {
      io.out(`${JSON.stringify(a, null, 2)}\n`);
      return 0;
    }
    const g = a.agreement;
    io.out(
      [
        `mode: ${a.mode}${a.configured ? "" : " (no ANTHROPIC_API_KEY: the agent does not run)"}`,
        `model: ${a.model}`,
        `spent in ${a.spend.month}: ${dollars(a.spend.spentMicros)} of ${dollars(a.ceilingMicros)}, ${a.spend.reviews} reviews${a.spend.reservedMicros > 0 ? `, ${dollars(a.spend.reservedMicros)} reserved` : ""}`,
        `waiting: ${a.waiting}`,
        g.compared === 0
          ? "agreement: no decision of yours on a story it reviewed yet (90 days)"
          : `agreement: ${g.agreed} of ${g.compared} of your decisions (90 days); it would have approved ${g.falseApprovals} you held or declined, and held or declined ${g.falseHolds} you approved`,
        "",
      ].join("\n"),
    );
    return 0;
  }
  if (values.yes !== true) {
    io.err(`agent ${sub} changes how the gallery is reviewed: add --yes\n`);
    return 2;
  }
  let body: object;
  if (sub === "mode") {
    if (!["off", "shadow", "assist", "auto"].includes(arg ?? "")) {
      io.err(`agent mode: off, shadow, assist or auto\n${USAGE}`);
      return 2;
    }
    body = { mode: arg };
  } else if (sub === "withdrawn") {
    if (args.length === 0 || !args.every((id) => /^[\w-]{1,64}$/.test(id))) {
      io.err(
        `agent withdrawn: the gallery ids of your declines that judged nothing of the content\n${USAGE}`,
      );
      return 2;
    }
    const r = await io.fetch(`${url}/withdrawn`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ galleryIds: args }),
    });
    if (!r.ok) {
      return refused(r);
    }
    const { marked } = (await r.json()) as { marked: number };
    io.out(
      `${marked} decline${marked === 1 ? "" : "s"} marked withdrawn: agreement leaves ${marked === 1 ? "it" : "them"} out\n`,
    );
    return 0;
  } else if (sub === "ceiling") {
    const d = Number(arg);
    if (arg === undefined || !Number.isFinite(d) || d < 0) {
      io.err(`agent ceiling: dollars a month, such as 25\n${USAGE}`);
      return 2;
    }
    body = { ceilingDollars: d };
  } else {
    io.err(USAGE);
    return 2;
  }
  const r = await io.fetch(url, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    return refused(r);
  }
  const set = (await r.json()) as { mode: string; ceilingMicros: number };
  io.out(
    `mode: ${set.mode} · ceiling: ${dollars(set.ceilingMicros)} a month\n`,
  );
  return 0;
}

/** One of `review agent --disagreements` (verdict-ops.ts's Disagreement). */
export interface Disagreement {
  readonly galleryId: string;
  readonly target: string;
  readonly revision: string;
  readonly kind: "approval" | "hold" | "other";
  readonly agent: string;
  readonly maintainer: string;
  readonly reason: string | null;
  readonly decidedAt: number;
}

/** A disagreement as `review agent --disagreements` lists it. */
function disagreementLine(d: Disagreement): string {
  const what =
    d.kind === "approval"
      ? "it would have approved what you kept out"
      : d.kind === "hold"
        ? "it would have kept out what you approved"
        : "both kept it out, differently";
  const why = d.reason === null ? "" : ` · ${printable(d.reason)}`;
  return `${d.galleryId}  ${new Date(d.decidedAt).toISOString()}  agent ${d.agent}, you ${d.maintainer}${d.target === "story" ? "" : ` (${d.target})`}: ${what}, at ${d.revision.slice(0, 12)}${why}\n`;
}

/** A report's id, as `review feedback list` shows them. */
const ID_USAGE =
  "a report's id, as `review feedback list` shows them, such as 2026-12-06T12:00:00.000Z-1a2b3c4d";

/**
 * `feedback`: triage of the reports Claude files on the service, over
 * its routes (src/review/review-api.ts's feedbackRoute). Lists print a
 * report as `vizmode feedback` prints a local one; with --json, each
 * command prints the route's answer whole, a refusal's too.
 */
async function feedback(
  sub: string | undefined,
  id: string | undefined,
  extra: boolean,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  const command = sub ?? "list";
  const call = (route: string, init: RequestInit = {}) =>
    io.fetch(`${io.origin}/review/feedback${route}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: `Bearer ${io.token}`,
      },
    });
  const post = (route: string, body: object) =>
    call(route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const usage = (why: string) => {
    io.err(`${why}\n${USAGE}`);
    return 2;
  };
  const refused = async (r: Response) => {
    io.err(
      r.status === 404 && !isJson(r)
        ? "refused: the review routes answer 404 to a wrong token, or where VIZMODE_REVIEW_TOKEN is not set\n"
        : `refused (${r.status}): ${(await r.text()).trim()}\n`,
    );
    return 1;
  };
  const listed = ["list", "dispositions", "backfill"].includes(command);
  if (listed ? id !== undefined : extra) {
    return usage(
      `feedback ${command} takes ${listed ? "no" : "one"} report id`,
    );
  }
  if (command === "list" || command === "dispositions") {
    const state = values.state ?? "new";
    if (command === "list" && !LISTED.includes(state as Feedback.State)) {
      return usage(`--state: one of ${LISTED.join(", ")}`);
    }
    const limit = values.limit === undefined ? undefined : Number(values.limit);
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) {
      return usage("--limit: a whole number, such as 50");
    }
    const query = new URLSearchParams(command === "list" ? { state } : {});
    if (values.cursor !== undefined) {
      query.set("cursor", values.cursor);
    }
    if (limit !== undefined) {
      query.set("limit", String(limit));
    }
    const route = command === "list" ? "" : "/dispositions";
    const r = await call(`${route}?${query.toString()}`);
    if (!r.ok) {
      return refused(r);
    }
    const more = (next: string | null) => {
      if (next !== null) {
        io.out(
          `more: review feedback ${command}${command === "list" ? ` --state ${state}` : ""} --cursor ${next}${limit === undefined ? "" : ` --limit ${limit}`}\n`,
        );
      }
    };
    if (command === "dispositions") {
      const page = (await r.json()) as Feedback.DispositionPage;
      if (values.json === true) {
        io.out(`${JSON.stringify(page, null, 2)}\n`);
        return 0;
      }
      io.out(
        page.records.length === 0
          ? `${values.cursor === undefined ? "no" : "no more"} dispositions\n`
          : page.records
              .map((d) => `${d.at}  ${d.id}  ${describeDisposition(d)}\n`)
              .join(""),
      );
      more(page.next);
      return 0;
    }
    const page = (await r.json()) as Feedback.ReportPage;
    if (!page.backfilled) {
      io.err(
        "the index is not backfilled: reports filed before it are not listed until `review feedback backfill --yes` runs\n",
      );
    }
    if (values.json === true) {
      io.out(`${JSON.stringify(page, null, 2)}\n`);
      return 0;
    }
    io.out(
      page.reports.length === 0
        ? `${values.cursor === undefined ? "no" : "no more"} ${state} reports\n`
        : page.reports.map(formatView).join(""),
    );
    more(page.next);
    return 0;
  }
  if (command === "backfill") {
    if (values.yes !== true) {
      return usage("backfill writes the feedback index: add --yes");
    }
    let step: Feedback.BackfillStep | null = { phase: "reports" };
    const sum = { indexed: 0, applied: 0, deleted: 0, forgotten: 0 };
    while (step !== null) {
      const r = await post("/backfill", step);
      if (!r.ok) {
        return refused(r);
      }
      const done = (await r.json()) as Feedback.Backfilled;
      sum.indexed += done.indexed;
      sum.applied += done.applied;
      sum.deleted += done.deleted;
      sum.forgotten += done.forgotten;
      step = done.next;
    }
    io.out(
      values.json === true
        ? `${JSON.stringify(sum)}\n`
        : `backfill: ${sum.indexed} reports indexed, ${sum.applied} earlier triage records applied, ${sum.deleted} cleared reports' messages deleted, ${sum.forgotten} earlier triage records deleted\n`,
    );
    return 0;
  }
  if (!["show", "ack", "clear"].includes(command)) {
    return usage(`no feedback command ${JSON.stringify(command)}`);
  }
  if (id === undefined || !REPORT_ID.test(id)) {
    return usage(ID_USAGE);
  }
  if (command === "show") {
    const r = await call(`/${id}`);
    if (!r.ok && !isJson(r)) {
      return refused(r);
    }
    const view = (await r.json()) as Feedback.View | { error: string };
    if (values.json === true) {
      io.out(`${JSON.stringify(view, null, 2)}\n`);
    } else if ("error" in view) {
      io.err(`${id}: ${view.error}\n`);
    } else {
      io.out(formatView(view));
    }
    return r.ok ? 0 : 1;
  }
  let body: object | undefined;
  if (command === "clear") {
    const given = [
      ...(values.issue === undefined
        ? []
        : [{ disposition: "issue", issue: values.issue }]),
      ...(values.dismissed === undefined
        ? []
        : [{ disposition: "dismissed", reason: values.dismissed }]),
      ...(values.escalated === undefined
        ? []
        : [{ disposition: "escalated", reason: values.escalated }]),
    ];
    if (given.length !== 1) {
      return usage(
        'clear takes one of --issue <url>, --dismissed "<reason>" or --escalated "<reason>"',
      );
    }
    if (values.escalated !== undefined && values.resolve === true) {
      return usage("--resolve goes with a final --issue or --dismissed");
    }
    body = {
      ...given[0]!,
      ...(values.resolve === true ? { resolve: true } : {}),
    };
  }
  if (values.yes !== true) {
    return usage(`feedback ${command} writes to the service: add --yes`);
  }
  const r =
    body === undefined
      ? await post(`/${id}/acknowledge`, {})
      : await post(`/${id}/clear`, body);
  if (!isJson(r)) {
    return refused(r);
  }
  const outcome = (await r.json()) as Feedback.Outcome;
  if (values.json === true) {
    io.out(`${JSON.stringify(outcome)}\n`);
  } else if (outcome.ok) {
    io.out(`${stepText(outcome)}\n`);
  } else {
    io.err(
      `not ${command === "ack" ? "acknowledged" : "cleared"}: ${id}: ${outcome.error}\n`,
    );
  }
  return outcome.ok ? 0 : 1;
}

function isJson(r: Response): boolean {
  return (r.headers.get("content-type") ?? "").startsWith("application/json");
}

/** A step taken, in words. */
function stepText(o: Extract<Feedback.Outcome, { ok: true }>): string {
  if (!("disposition" in o.record)) {
    return `acknowledged ${o.id}`;
  }
  return o.state === "escalated"
    ? `escalated ${o.id}: ${o.record.reason ?? ""}; its report is kept until it is cleared with --resolve`
    : `cleared ${o.id}: ${describeDisposition(o.record)}; its message is deleted`;
}

/** An issuer, as the issuers routes answer it (vizmode-auth's issuer/). */
interface IssuerRecord {
  readonly issuer: string;
  readonly name: string;
  readonly tenant: string | null;
  readonly registeredAt: number;
}

function issuerLine(i: IssuerRecord): string {
  return `${i.issuer}  ${i.name}${i.tenant === null ? "" : `  tenant ${i.tenant}`}  registered ${new Date(i.registeredAt).toISOString()}\n`;
}

/**
 * `issuer`: auto-connect's registered issuers, listed, added or
 * removed. Claude-issued identities need none of this.
 */
async function issuers(
  sub: string | undefined,
  url: string | undefined,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  const send = (route: string, body?: unknown) =>
    io.fetch(`${io.origin}/review/issuers${route}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${io.token}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const refused = async (r: Response) => {
    io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
    return 1;
  };
  if (sub === undefined || sub === "list") {
    const r = await send("");
    if (!r.ok) {
      return refused(r);
    }
    const { issuers: all } = (await r.json()) as { issuers: IssuerRecord[] };
    io.out(
      values.json === true
        ? `${JSON.stringify(all, null, 2)}\n`
        : all.length === 0
          ? "no issuers registered; Claude-issued identities need none\n"
          : all.map(issuerLine).join(""),
    );
    return 0;
  }
  const subs = [
    "add",
    "remove",
    "show",
    "block",
    "unblock",
    "prove",
    "members",
  ];
  if (!subs.includes(sub)) {
    io.err(
      `issuer: list, add, remove, show, block, unblock, prove or members\n${USAGE}`,
    );
    return 2;
  }
  if (url === undefined) {
    io.err(`the issuer URL, exactly as its assertions' iss names it\n${USAGE}`);
    return 2;
  }
  if (sub === "show" || sub === "members") {
    return issuerReads(sub, url, values, io, send, refused);
  }
  if (sub === "block" || sub === "unblock" || sub === "prove") {
    return issuerChanges(sub, url, values, io, send, refused);
  }
  if (values.yes !== true) {
    io.err(
      `${sub === "add" ? "registering" : "removing"} an issuer changes who may connect: add --yes\n`,
    );
    return 2;
  }
  if (sub === "remove") {
    const r = await send("/remove", { issuer: url });
    if (!r.ok) {
      return refused(r);
    }
    const { removed } = (await r.json()) as { removed: boolean };
    io.out(
      removed
        ? `removed ${url}: its registration and its proof, with whom the code went to\n`
        : `${url} was not registered, nor given a proof code\n`,
    );
    return 0;
  }
  if (values.name === undefined) {
    io.err(`--name: the organization's name\n${USAGE}`);
    return 2;
  }
  const r = await send("", {
    issuer: url,
    name: values.name,
    tenant: values.tenant ?? null,
  });
  if (!r.ok) {
    return refused(r);
  }
  const added = (await r.json()) as IssuerRecord;
  io.out(
    values.json === true
      ? `${JSON.stringify(added, null, 2)}\n`
      : `registered ${issuerLine(added)}`,
  );
  return 0;
}

/** An issuer's standing, as the standing route answers it. */
interface StandingRecord {
  readonly issuer: string;
  readonly registered: IssuerRecord | null;
  readonly standing: {
    readonly blockedAt: number | null;
    readonly proofCode: string | null;
    readonly proofContact: string | null;
    readonly proofIssuedAt: number | null;
    readonly provenAt: number | null;
  } | null;
}

/** One of an organization's accounts, as the issuer's members route lists it. */
interface MemberRecord {
  readonly personId: string;
  readonly email: string;
  readonly createdAt: number;
  readonly lastUsedAt: number;
  readonly stories: number;
  readonly shared: number;
}

function day(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** What the maintainer has done about an issuer, in lines. */
function standingLines(s: StandingRecord): string {
  const st = s.standing;
  const lines = [
    `${s.issuer}${s.registered === null ? "" : `  ${s.registered.name}`}`,
    st?.blockedAt != null
      ? `blocked since ${new Date(st.blockedAt).toISOString()}`
      : "not blocked",
    st?.provenAt != null
      ? `admin proven ${new Date(st.provenAt).toISOString()} (code given to ${st.proofContact ?? "?"})`
      : st?.proofCode != null
        ? `proof pending: code ${st.proofCode}, given to ${st.proofContact ?? "?"} ${new Date(st.proofIssuedAt ?? 0).toISOString()}`
        : "no admin proven",
  ];
  return `${lines.join("\n")}\n`;
}

/**
 * `issuer show` and `issuer members`: what the maintainer has done
 * about an issuer, and its accounts, for its admin once proven. The
 * list says first whether they are.
 */
async function issuerReads(
  sub: "show" | "members",
  url: string,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
  send: (route: string, body?: unknown) => Promise<Response>,
  refused: (r: Response) => Promise<number>,
): Promise<number> {
  const q = new URLSearchParams({ issuer: url }).toString();
  const standing = await send(`/standing?${q}`);
  if (!standing.ok) {
    return refused(standing);
  }
  const s = (await standing.json()) as StandingRecord;
  if (sub === "show") {
    io.out(
      values.json === true
        ? `${JSON.stringify(s, null, 2)}\n`
        : standingLines(s),
    );
    return 0;
  }
  const r = await send(`/members?${q}`);
  if (!r.ok) {
    return refused(r);
  }
  const { members: all } = (await r.json()) as { members: MemberRecord[] };
  if (values.json === true) {
    io.out(`${JSON.stringify(all, null, 2)}\n`);
    return 0;
  }
  if (s.standing?.provenAt == null) {
    io.err(
      "no admin of this organization is proven: give this list to no one until `review issuer prove` says they are\n",
    );
  }
  io.out(
    all.length === 0
      ? "no accounts\n"
      : all
          .map(
            (m) =>
              `${m.email === "" ? "(no email)" : m.email}  made ${day(m.createdAt)}  last used ${day(m.lastUsedAt)}  ${m.stories} ${m.stories === 1 ? "story" : "stories"}, ${m.shared} shared  ${m.personId}\n`,
          )
          .join(""),
  );
  return 0;
}

/**
 * `issuer block`, `unblock` and `prove`: refusing an organization's
 * members, trusting them again, or giving whoever asks to administer
 * its connection a code to prove it by.
 */
async function issuerChanges(
  sub: "block" | "unblock" | "prove",
  url: string,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
  send: (route: string, body?: unknown) => Promise<Response>,
  refused: (r: Response) => Promise<number>,
): Promise<number> {
  if (sub === "prove" && values.contact === undefined) {
    io.err(`--contact: whom the code is for, as they wrote in\n${USAGE}`);
    return 2;
  }
  if (values.yes !== true) {
    io.err(
      sub === "prove"
        ? "a new code replaces any given before: add --yes\n"
        : `${sub === "block" ? "blocking" : "unblocking"} an issuer changes who may connect, and blocking signs its members out of the site: add --yes\n`,
    );
    return 2;
  }
  const r =
    sub === "prove"
      ? await send("/prove", { issuer: url, contact: values.contact })
      : await send("/block", { issuer: url, blocked: sub === "block" });
  if (!r.ok) {
    return refused(r);
  }
  const answer = (await r.json()) as
    | StandingRecord["standing"]
    | { standing: StandingRecord["standing"]; ended: number };
  if (values.json === true) {
    io.out(`${JSON.stringify(answer, null, 2)}\n`);
    return 0;
  }
  if (sub === "prove") {
    const code = (answer as NonNullable<StandingRecord["standing"]>).proofCode;
    io.out(
      `proof code for ${url}: ${code ?? "?"}\n` +
        "Give it to them, to enter as the Tenant ID in Claude's auto-connect setup for VizMode, and to clear once proven. It works for 7 days. Then `review issuer show` says whether an assertion carried it.\n",
    );
    return 0;
  }
  const { ended } = answer as { ended: number };
  io.out(
    sub === "block"
      ? `blocked ${url}; ended ${ended} ${ended === 1 ? "session" : "sessions"} on the site\n`
      : `unblocked ${url}\n`,
  );
  return 0;
}

/**
 * `member`: the accounts auto-connect made, found by the email a member
 * writes from, and deleted as they ask.
 */
async function members(
  sub: string | undefined,
  arg: string | undefined,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  const headers = { authorization: `Bearer ${io.token}` };
  if (sub === "find" && arg !== undefined) {
    const r = await io.fetch(
      `${io.origin}/review/members?${new URLSearchParams({ email: arg }).toString()}`,
      {
        headers,
      },
    );
    if (!r.ok) {
      io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
      return 1;
    }
    const { members: found } = (await r.json()) as {
      members: { personId: string; issuer: string; createdAt: number }[];
    };
    io.out(
      values.json === true
        ? `${JSON.stringify(found, null, 2)}\n`
        : found.length === 0
          ? "no account auto-connect made has that email\n"
          : found
              .map(
                (m) =>
                  `${m.personId}  ${m.issuer}  made ${new Date(m.createdAt).toISOString()}\n`,
              )
              .join(""),
    );
    return 0;
  }
  if (sub === "delete" && arg !== undefined) {
    if (!/^[0-9a-f]{32}$/.test(arg)) {
      io.err(`a person id: 32 hex digits, as member find shows\n${USAGE}`);
      return 2;
    }
    if (values.yes !== true) {
      io.err(
        "deleting an account deletes every story of theirs, for good: add --yes\n",
      );
      return 2;
    }
    const r = await io.fetch(`${io.origin}/review/members/${arg}/delete`, {
      method: "POST",
      headers,
    });
    if (!r.ok) {
      io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
      return 1;
    }
    io.out(`deleted ${arg}\n`);
    return 0;
  }
  if (sub === "retention") {
    if (values.yes !== true) {
      io.err(
        "this sets the 180-day deletion of every work account that has none: add --yes\n",
      );
      return 2;
    }
    const r = await io.fetch(`${io.origin}/review/members/retention`, {
      method: "POST",
      headers,
    });
    if (!r.ok) {
      io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
      return 1;
    }
    const { set } = (await r.json()) as { set: number };
    io.out(
      `set the retention of ${set} work ${set === 1 ? "account" : "accounts"} made before it\n`,
    );
    return 0;
  }
  io.err(`member: find <email>, delete <person>, or retention\n${USAGE}`);
  return 2;
}

/**
 * `minutes`: a person's voice minutes, by their id (a feedback report's
 * `person`, never an email); with `--grant <minutes>`, minutes given by
 * hand, which never expire, as bought ones don't.
 */
/**
 * `review shelve <gallery id | series page> <category> (--dry-run | --yes)`:
 * a published story or series moved to another shelf (the service's
 * review-shelve.ts), at once: a shelf is no part of what review
 * approves.
 */
async function shelve(
  id: string | undefined,
  category: string | undefined,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  if (id === undefined || !/^[\w-]{1,64}$/.test(id)) {
    io.err(`a story's gallery id or a series' page id\n${USAGE}`);
    return 2;
  }
  if (category === undefined) {
    io.err(`the category to move it to\n${USAGE}`);
    return 2;
  }
  const dryRun = values["dry-run"] === true;
  if (!dryRun && values.yes !== true) {
    io.err(
      "moving a published story changes the gallery: add --yes, or --dry-run to see what would move\n",
    );
    return 2;
  }
  const r = await io.fetch(`${io.origin}/review/shelve`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${io.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id, category, dryRun }),
  });
  if (!r.ok) {
    io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
    return 1;
  }
  const { moved } = (await r.json()) as {
    moved: {
      id: string;
      kind: string;
      title: string | null;
      from: string;
      to: string;
      outcome: string;
    }[];
  };
  for (const m of moved) {
    io.out(
      `${m.kind} ${m.id} "${m.title ?? "untitled"}": ${m.from} → ${m.to}: ${m.outcome}\n`,
    );
  }
  return 0;
}

async function minutes(
  personId: string | undefined,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  if (personId === undefined || !/^[0-9a-f]{32}$/.test(personId)) {
    io.err(`a person id: 32 hex digits\n${USAGE}`);
    return 2;
  }
  const given = values.grant;
  if (given !== undefined && !/^[1-9]\d{0,5}$/.test(given)) {
    io.err(`--grant: a whole number of minutes, from 1\n${USAGE}`);
    return 2;
  }
  if (given !== undefined && values.yes !== true) {
    io.err("a grant gives the person minutes: add --yes\n");
    return 2;
  }
  const r = await io.fetch(`${io.origin}/review/minutes/${personId}`, {
    method: given === undefined ? "GET" : "POST",
    headers: {
      authorization: `Bearer ${io.token}`,
      ...(given === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(given === undefined
      ? {}
      : {
          body: JSON.stringify({
            grant: Number(given),
            ...(values.note === undefined ? {} : { note: values.note }),
          }),
        }),
  });
  if (!r.ok) {
    io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
    return 1;
  }
  const view = (await r.json()) as {
    charsPerMinute: number;
    month: string;
    free: { allowance: number; used: number; left: number };
    bought: number;
    held: number;
    usage: { stories: number; exports: number; publications: number };
  };
  if (values.json === true) {
    io.out(`${JSON.stringify(view, null, 2)}\n`);
    return 0;
  }
  const m = (chars: number) => Math.floor(chars / view.charsPerMinute);
  const u = view.usage;
  io.out(
    `${personId}: ${m(view.free.left)} of ${m(view.free.allowance)} free minutes left in ${view.month}, ${m(view.bought)} bought${view.held > 0 ? ` (${view.held} characters being voiced)` : ""}\n` +
      `${view.month}: ${u.stories} stories, ${u.exports} exports, ${u.publications} published\n`,
  );
  return 0;
}

/** The most stories one backfill request names (review-api.ts). */
const BACKFILL_BATCH = 100;

/**
 * `assets`: the asset registry (src/asset/asset.ts). Without a
 * subcommand, its counts. `backfill` has every story say what it
 * holds, by its object's id as Cloudflare's API lists them; `seal`
 * runs the backfill and, only if it reached every story, seals the
 * registry, after which no asset is legacy and each that no story
 * holds is deleted. `--no-backfill` seals without it, which is right
 * only where every story was made after the registry, as on a new
 * local stack.
 */
async function assets(
  sub: string | undefined,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  const call = (route: string, init: RequestInit = {}) =>
    io.fetch(`${io.origin}/review/assets${route}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: `Bearer ${io.token}`,
      },
    });
  const refused = async (r: Response) => {
    io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
    return 1;
  };
  if (sub === undefined || sub === "status") {
    const r = await call("");
    if (!r.ok) {
      return refused(r);
    }
    const shards = (await r.json()) as ShardStatus[];
    if (values.json === true) {
      io.out(`${JSON.stringify(shards, null, 2)}\n`);
      return 0;
    }
    const sum = (f: (s: ShardStatus) => number) =>
      shards.reduce((n, s) => n + f(s), 0);
    const sealed = shards.filter((s) => s.sealedAt !== null).length;
    io.out(
      `keys ${sum((s) => s.keys)}  holds ${sum((s) => s.holds)}  legacy ${sum((s) => s.legacy)}  condemned ${sum((s) => s.condemned)}  sealed ${sealed}/${shards.length}\n`,
    );
    return 0;
  }
  if (sub !== "backfill" && sub !== "seal") {
    io.err(USAGE);
    return 2;
  }
  if (values.yes !== true) {
    io.err(`${sub} changes the asset registry: add --yes\n`);
    return 2;
  }
  if (sub === "backfill" || values["no-backfill"] !== true) {
    if (io.storyObjects === undefined) {
      io.err(
        "the backfill lists every story through Cloudflare's API, which a local stack has none of; where every story was made after the registry, seal with --no-backfill\n",
      );
      return 2;
    }
    let objects: string[];
    try {
      objects = await io.storyObjects();
    } catch (err) {
      io.err(`listing the stories failed: ${(err as Error).message}\n`);
      return 1;
    }
    let keys = 0;
    let stories = 0;
    const failed: string[] = [];
    for (let i = 0; i < objects.length; i += BACKFILL_BATCH) {
      const r = await call("/backfill", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ objects: objects.slice(i, i + BACKFILL_BATCH) }),
      });
      if (!r.ok) {
        return refused(r);
      }
      for (const h of (await r.json()) as {
        object: string;
        keys?: number | null;
        error?: string;
      }[]) {
        if (h.error !== undefined) {
          failed.push(`${h.object}: ${h.error}`);
        } else if (h.keys !== null && h.keys !== undefined) {
          stories++;
          keys += h.keys;
        }
      }
    }
    io.out(
      `backfill: ${objects.length} objects, ${stories} stories, ${keys} keys newly held\n`,
    );
    if (failed.length > 0) {
      io.err(
        `${failed.length} stories failed, so nothing is sealed; run it again:\n${failed.join("\n")}\n`,
      );
      return 1;
    }
    if (sub === "backfill") {
      return 0;
    }
  }
  const r = await call("/seal", { method: "POST" });
  if (!r.ok) {
    return refused(r);
  }
  const sealed = (await r.json()) as { deleted: number; failed: number };
  io.out(
    `sealed: ${sealed.deleted} assets no story holds deleted${sealed.failed > 0 ? `, ${sealed.failed} to try again (the shards' alarms will)` : ""}\n`,
  );
  return sealed.failed > 0 ? 1 : 0;
}

/**
 * The arguments with every word that is not one of the options moved
 * after "--", and each option's value joined to it (`--into=…`). A
 * gallery id is base64url and may begin with "-", which parseArgs would
 * otherwise read as an unknown option, or as a value too ambiguous to
 * take: `--into -qw9bZYowFL0` was a usage error, one gallery id in 64.
 */
export function positionalsLast(argv: readonly string[]): string[] {
  const options: string[] = [];
  const positionals: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i]!;
    const name = word.startsWith("--")
      ? word.slice(2).split("=")[0]!
      : word === "-o"
        ? "out"
        : undefined;
    const option =
      name !== undefined && Object.hasOwn(OPTIONS, name)
        ? OPTIONS[name as keyof typeof OPTIONS]
        : undefined;
    if (option === undefined) {
      positionals.push(word);
      continue;
    }
    if (
      option.type === "string" &&
      !word.includes("=") &&
      i + 1 < argv.length
    ) {
      // Joined to its option: parseArgs refuses a separate value that
      // begins with a dash as ambiguous, and a gallery id may (#210).
      options.push(`--${name}=${argv[++i]!}`);
    } else {
      options.push(word);
    }
  }
  return [...options, "--", ...positionals];
}

function parse(argv: readonly string[]) {
  return parseArgs({
    args: positionalsLast(argv),
    allowPositionals: true,
    options: OPTIONS,
  });
}

/**
 * `import`: a story on this computer, sent to the service and into
 * review. Its public form (core's fork.ts) with every asset it names,
 * as a fork carries them; the service checks it all again
 * (src/review/review-upload.ts), makes it a story of its curated
 * studio, and submits it.
 */
async function importSession(
  name: string | undefined,
  values: ReturnType<typeof parse>["values"],
  io: ReviewIo,
): Promise<number> {
  if (name === undefined || !/^[\w-]{1,64}$/.test(name)) {
    io.err(`a local session's name, as ~/.vizmode/sessions has them\n${USAGE}`);
    return 2;
  }
  if (values.category !== undefined && !isCategoryId(values.category)) {
    io.err(`--category: one of ${CATEGORY_IDS.join(", ")}\n`);
    return 2;
  }
  if (values.license !== undefined && !isLicenseId(values.license)) {
    io.err(`--license: one of ${LICENSE_IDS.join(", ")}\n`);
    return 2;
  }
  if (values.credit !== undefined && creditOf(values.credit) === null) {
    io.err("--credit: a name of 1 to 80 characters\n");
    return 2;
  }
  const into = values.into;
  const dryRun = values["dry-run"] === true;
  if (into !== undefined && !/^[\w-]{1,64}$/.test(into)) {
    io.err("--into: the gallery id of a curated story, as list shows them\n");
    return 2;
  }
  if (into === undefined && dryRun) {
    io.err("--dry-run says what an import --into would change: add --into\n");
    return 2;
  }
  if (into !== undefined && values.again === true) {
    io.err("--again is for a new story; --into makes a new revision\n");
    return 2;
  }
  if (values.yes !== true && !dryRun) {
    io.err(
      into === undefined
        ? "import sends a story to the gallery's review: add --yes\n"
        : "import --into sends a new revision to the gallery's review: add --yes, or --dry-run to see what would change\n",
    );
    return 2;
  }
  const root = io.sessions ?? sessionsDir();
  const store = new FileStore(name, root);
  const record = await store.load();
  if (record === null) {
    io.err(`no session ${name} in ${root}\n`);
    return 1;
  }
  const form = publicStory(record);
  // Into a curated story, its shelf stays unless --category says one.
  const category =
    into === undefined ? (values.category ?? form.category) : values.category;
  const problems = [
    ...((form.title ?? "").trim() === "" ? ["it has no title"] : []),
    ...((form.description ?? "").trim() === ""
      ? ["it has no description"]
      : []),
    ...(category === undefined && into === undefined
      ? [
          `it has no category: add --category, one of ${CATEGORY_IDS.join(", ")}`,
        ]
      : []),
    ...(form.beats.length === 0 ? ["it has no beats"] : []),
    ...form.beats.flatMap((b) =>
      b.lines
        .filter((l) => l.audio === undefined)
        .map((l) => `${b.id} ${l.id} has no voice`),
    ),
  ];
  const assets: Record<string, { type: string; data: string }> = {};
  for (const key of transferKeys(form)) {
    const asset = await store.getAsset(key);
    if (asset === null) {
      problems.push(`its asset ${key} is missing`);
    } else {
      assets[key] = {
        type: asset.type,
        data: Buffer.from(asset.bytes).toString("base64"),
      };
    }
  }
  if (problems.length > 0) {
    io.err(`${name} can't go to the gallery: ${problems.join("; ")}\n`);
    return 1;
  }
  // A copy of a published story says so, and follows its license.
  const origin = record.forkedFrom;
  const license =
    origin?.license === undefined
      ? undefined
      : readStoryLicense(origin.license);
  const body = JSON.stringify({
    story: { ...form, assets },
    ...(category === undefined ? {} : { category }),
    ...(into === undefined ? {} : { into }),
    ...(dryRun ? { dryRun: true } : {}),
    ...(values.license === undefined ? {} : { license: values.license }),
    ...(values.credit === undefined ? {} : { credit: values.credit }),
    ...(origin === undefined
      ? {}
      : {
          forkedFrom: {
            ...(origin.title === undefined ? {} : { title: origin.title }),
            ...(origin.gallery === undefined
              ? {}
              : { gallery: origin.gallery }),
            ...(license === undefined ? {} : { license }),
          },
        }),
    ...(values.again === true ? { again: true } : {}),
  });
  if (Buffer.byteLength(body) > MAX_UPLOAD_BYTES) {
    io.err(
      `${name} is ${Buffer.byteLength(body)} bytes with its narration and pictures, more than the ${MAX_UPLOAD_BYTES} an import takes\n`,
    );
    return 1;
  }
  const r = await io.fetch(`${io.origin}/review/import`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${io.token}`,
      "content-type": "application/json",
    },
    body,
  });
  if (!r.ok) {
    const said = (await r.text()).trim();
    // A wrong token's 404 says only "not found"; --into's names the id.
    io.err(
      r.status === 404 && said === "not found"
        ? "refused: the review routes answer 404 to a wrong token, or where VIZMODE_REVIEW_TOKEN is not set\n"
        : `refused (${r.status}): ${said}\n`,
    );
    return 1;
  }
  if (dryRun) {
    io.out(planText((await r.json()) as Plan));
    return 0;
  }
  const s = (await r.json()) as Submission & { readonly review?: Reviewing };
  io.out(line(s));
  const where =
    values.origin !== undefined
      ? ` --origin ${values.origin}`
      : values.local === true
        ? " --local"
        : "";
  const decides = decider(s.review, s.galleryId, where);
  io.out(
    s.target === "change"
      ? `a change to the published story, in review; the gallery and its page show the approved version until it is approved. ${decides}\n`
      : s.state === "published"
        ? "the same as the published version, as the public sees it: nothing waits for review\n"
        : `in review. ${decides}\n`,
  );
  return 0;
}

/** Who decides an import, as the import route says it (review-ops.ts). */
export interface Reviewing {
  readonly mode: "off" | "shadow" | "assist" | "auto";
  readonly agent: boolean;
}

/**
 * Who decides what an import sent, in the mode the review agent runs
 * in: in auto the agent, approving only when every check passes, else
 * holding it for the maintainer; otherwise the maintainer, whom assist
 * lets the agent hold or decline before. A server that doesn't say is
 * taken to leave it to the maintainer.
 */
function decider(
  review: Reviewing | undefined,
  galleryId: string,
  where: string,
): string {
  if (review?.agent === true && review.mode === "auto") {
    return `The review agent decides it in a moment (auto mode), approving it only when every check passes, else holding it for you; see where it stands: review show ${galleryId}${where}`;
  }
  const approve = `review approve ${galleryId} --yes${where}`;
  return review?.agent === true && review.mode === "assist"
    ? `The review agent may hold or decline it first (assist mode); approving it is yours: ${approve}`
    : `Approving it is yours: ${approve}`;
}

/** What an import --into would change, as the route answers a dry run. */
export interface Plan {
  readonly dryRun: true;
  readonly galleryId: string;
  readonly state: string;
  readonly waiting: string | null;
  readonly beats: { readonly from: number; readonly to: number };
  /** How the beats differ from the approved version's; null where it couldn't be read. */
  readonly content?: {
    readonly changed: number;
    readonly added: number;
    readonly removed: number;
    readonly lines: number;
  } | null;
  readonly lines: { readonly voiced: number; readonly total: number };
  readonly title: { readonly from: string; readonly to: string };
  readonly description: { readonly from: string; readonly to: string };
  readonly category: { readonly from: string; readonly to: string };
  readonly license: {
    readonly from: Submission["license"];
    readonly to: NonNullable<Submission["license"]>;
  };
  readonly as: "change" | "submission";
  readonly review?: Reviewing;
}

/** A dry run's plan, as `import --into --dry-run` prints it. */
export function planText(p: Plan): string {
  const words = (name: string, c: { from: string; to: string }) =>
    c.from === c.to
      ? [`${name}: unchanged, "${printable(c.to)}"`]
      : [`${name}:`, `  - ${printable(c.from)}`, `  + ${printable(c.to)}`];
  const said = licenseText;
  return [
    `dry run, nothing written: ${p.galleryId} (${p.state}${p.waiting === null ? "" : `, a change ${p.waiting} waiting, which this replaces`})`,
    beatsText(p),
    ...(p.content == null
      ? []
      : [`lines new or rewritten: ${p.content.lines} of ${p.lines.total}`]),
    `lines voiced: ${p.lines.voiced} of ${p.lines.total}`,
    ...words("title", p.title),
    ...words("description", p.description),
    `category: ${p.category.from === p.category.to ? `unchanged, ${p.category.to}` : `${p.category.from} → ${p.category.to}`}`,
    `license: ${said(p.license.from) === said(p.license.to) ? `unchanged, ${said(p.license.to)}` : `${said(p.license.from)} → ${said(p.license.to)}`}`,
    p.as === "change"
      ? `it would wait in review as a change; the gallery and its page show the approved version until it is approved, ${approver(p.review)}`
      : `it would go to review anew, as the story's own submission, under the same gallery id, to be approved ${approver(p.review)}`,
    "",
  ].join("\n");
}

/**
 * The beats line of a dry run: their count, and what changed in them
 * against the approved version, so a revision that keeps the count and
 * changes what its beats say never reads "unchanged".
 */
function beatsText(p: Plan): string {
  const count =
    p.beats.from === p.beats.to
      ? `${p.beats.to}`
      : `${p.beats.from} → ${p.beats.to}`;
  if (p.content === undefined || p.content === null) {
    return `beats: ${count}${p.content === null ? ", content not compared: the approved version's public form is not kept" : ""}`;
  }
  const c = p.content;
  const parts = [
    ...(c.changed > 0 ? [`${c.changed} changed`] : []),
    ...(c.added > 0 ? [`${c.added} added`] : []),
    ...(c.removed > 0 ? [`${c.removed} removed`] : []),
  ];
  return parts.length === 0
    ? `beats: unchanged, ${count}`
    : `beats: ${count}, ${parts.join(", ")}`;
}

/** Who approves, as a dry run's last line ends. */
function approver(review: Reviewing | undefined): string {
  if (review?.agent === true && review.mode === "auto") {
    return "by the review agent in auto mode, which approves only when every check passes, else holds it for you";
  }
  return review?.agent === true && review.mode === "assist"
    ? "by you (the review agent, in assist mode, may hold or decline it first)"
    : "by you";
}

function line(s: Submission): string {
  const why = s.reason === null ? "" : ` · ${s.reason}`;
  return `${s.galleryId}  ${s.state}  ${s.category}  ${licensed(s)}  "${printable(s.entry.title)}"  submitted ${s.submittedAt}${why}${changes(s)}${preparing(s)}${agentMark(s)}\n`;
}

/**
 * Its mark while its snapshot is not kept, as a line ends: review can
 * neither read nor decide on it yet, or, held, its story could not keep
 * it, and its author submits it again.
 */
function preparing(s: Submission): string {
  if (s.prepared !== false) {
    return "";
  }
  return s.state === "in-review"
    ? " · being prepared for review: decide in a moment"
    : " · could not be prepared: its author submits it again";
}

/** The agent's latest verdict, as a line ends: "agent: hold P3 P13!". */
function agentMark(s: Submission): string {
  const a = s.agent;
  if (a === undefined || a === null) {
    return "";
  }
  const said =
    a.recommendation === null
      ? `failed (${a.failure ?? "?"})`
      : `${a.recommendation} (${a.confidence})`;
  const flags = [
    ...a.flagged,
    ...(a.urgent ? ["URGENT"] : []),
    ...(a.injection ? ["injection"] : []),
  ];
  return ` · agent: ${said} → ${a.decision}${a.applied ? "" : " (not applied)"}${flags.length === 0 ? "" : ` ${flags.join(" ")}`}`;
}

/**
 * A change's mark, as a line ends: what it changes of the published
 * version, which the gallery shows until it is approved.
 */
function changes(s: Submission): string {
  return s.target === "change"
    ? ` · a change to the published story: ${(s.changed ?? []).join(", ") || "nothing listed"}`
    : "";
}

/** A submission's license as a line names it: "CC BY 4.0 by VizMode". */
function licensed(s: Submission): string {
  return licenseText(s.license);
}

function licenseText(l: Submission["license"] | undefined): string {
  if (l === null || l === undefined) {
    return "no license";
  }
  return `${licenseOf(l.id, l.version)?.name ?? `${l.id} ${l.version}`} by ${l.credit}`;
}

function shown(s: Submission): string {
  const e = s.entry;
  const minutes = `${Math.floor(e.durationSeconds / 60)}:${String(e.durationSeconds % 60).padStart(2, "0")}`;
  return [
    `${s.galleryId}: ${s.state}${s.reason === null ? "" : ` (${s.reason})`}${preparing(s)}`,
    ...(s.target === "change"
      ? [
          `a change to the published story, which the gallery shows until it is approved; it changes: ${(s.changed ?? []).join(", ")}`,
        ]
      : []),
    `title: ${e.title}`,
    `description: ${e.description}`,
    `category: ${s.category} · audience: ${e.audience} · ${e.beats} beats · ${minutes}`,
    `submitted ${s.submittedAt} by ${s.author}${s.publishedAt === null ? "" : ` · published ${s.publishedAt}`}`,
    `license: ${licensed(s)}`,
    ...(e.sources.length === 0
      ? []
      : [
          "sources:",
          ...e.sources.map(
            (src) =>
              `  ${src.title}${src.by === undefined ? "" : `, ${src.by}`}${src.year === undefined ? "" : ` (${src.year})`}${src.url === undefined ? "" : ` <${src.url}>`}`,
          ),
        ]),
    "narration:",
    ...e.narration.map((l, i) => `  ${i + 1}. ${l}`),
    "",
  ].join("\n");
}

/** The local stack's vizmode-mcp, as `pnpm dev` runs it. */
const LOCAL = "http://localhost:8787";

async function tokenFor(local: boolean): Promise<string> {
  const given = process.env["VIZMODE_REVIEW_TOKEN"];
  if (given !== undefined && given !== "") {
    return given;
  }
  if (!local) {
    const file = path.join(
      os.homedir(),
      "<private folder>",
    );
    const text = await fs.readFile(file, "utf8").catch(() => "");
    if (text.trim() !== "") {
      return text.trim();
    }
  }
  console.error(
    "vizmode review: set VIZMODE_REVIEW_TOKEN to the maintainer's token (for production, or keep it in <private folder>)",
  );
  process.exit(2);
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  let flags: ReturnType<typeof parse>["values"];
  try {
    flags = parse(argv).values;
  } catch (err) {
    console.error(`${(err as Error).message}\n${USAGE}`);
    process.exit(2);
  }
  const local = flags.local === true || flags.origin !== undefined;
  const here = fileURLToPath(new URL("../", import.meta.url));
  const origin =
    flags.origin ??
    (local ? LOCAL : varOf(readConfig(here, ENV), "VIZMODE_ORIGIN"));
  if (origin === undefined) {
    console.error("vizmode review: production's config names no origin");
    process.exit(2);
  }
  const config = readConfig(here, ENV);
  process.exitCode = await runReview(argv, {
    fetch: (url, init) => fetch(url, init),
    origin: origin.replace(/\/$/, ""),
    token: await tokenFor(local),
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
    ...(local
      ? {}
      : {
          storyObjects: async () => {
            const token = wranglerToken();
            return durableObjects(
              token,
              await accountId(token),
              config.name ?? "vizmode-mcp",
              "StoryDomain",
            );
          },
          objects: async (family: Family) => {
            const token = wranglerToken();
            const auth = readConfig(
              fileURLToPath(new URL("../../auth/", import.meta.url)),
              ENV,
            );
            return family === "people"
              ? durableObjects(
                  token,
                  await accountId(token),
                  auth.name ?? "vizmode-auth",
                  "PersonDomain",
                )
              : durableObjects(
                  token,
                  await accountId(token),
                  config.name ?? "vizmode-mcp",
                  "StudioDomain",
                );
          },
        }),
  });
}
