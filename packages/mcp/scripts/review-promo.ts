/**
 * `review promo …`: promo codes, made and watched by the maintainer
 * in production storage (vizmode-mcp's src/review/review-promo.ts, then
 * vizmode-auth's promo/). Nothing here writes a code anywhere but the
 * request it sends, in its body, never its URL; the repository holds
 * none. A code typed on the command line is in the shell's history,
 * unless the shell keeps lines that begin with a space out of it (zsh's
 * HIST_IGNORE_SPACE, bash's HISTCONTROL=ignorespace).
 *
 *   review promo [list] [--json]
 *   review promo create <CODE> (--minutes <n> [--expire-days <d>] |
 *       --percent <p> | --off <dollars>) --uses <n> [--per-account <n>]
 *       [--starts <date>] [--ends <date>] [--work] [--note "…"] --yes
 *   review promo show <CODE> [--json]
 *   review promo pause|resume <CODE> --yes
 *   review promo change <CODE> [--ends <date>|never] [--uses <n>] --yes
 *
 * Dates are days in UTC (`2027-01-31`), or times (`2027-01-31T17:00Z`);
 * a code runs from the start of its `--starts` day through the whole of
 * its `--ends` day.
 */

/** What runReview's parse gives, as far as promo reads it. */
export interface PromoFlags {
  readonly json?: boolean | undefined;
  readonly yes?: boolean | undefined;
  readonly note?: string | undefined;
  readonly minutes?: string | undefined;
  readonly percent?: string | undefined;
  readonly off?: string | undefined;
  readonly uses?: string | undefined;
  readonly "per-account"?: string | undefined;
  readonly "expire-days"?: string | undefined;
  readonly starts?: string | undefined;
  readonly ends?: string | undefined;
  readonly work?: boolean | undefined;
}

/** What it needs of runReview's io. */
export interface PromoIo {
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>;
  readonly origin: string;
  readonly token: string;
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

/** A code with its uses counted, as the routes answer. */
interface Summary {
  readonly code: string;
  readonly kind: "minutes" | "percent" | "amount";
  readonly amount: number;
  readonly maxUses: number;
  readonly maxPerAccount: number;
  readonly startsAt: number | null;
  readonly endsAt: number | null;
  readonly work: boolean;
  readonly note: string | null;
  readonly minutesExpireDays: number | null;
  readonly paused: boolean;
  readonly createdAt: number;
  readonly uses: {
    readonly reserved: number;
    readonly committed: number;
    readonly released: number;
  };
}

interface Use {
  readonly useId: string;
  readonly personId: string;
  readonly purpose: "redeem" | "checkout";
  readonly state: "reserved" | "committed" | "released";
  readonly reservedAt: number;
  readonly decidedAt: number | null;
  readonly handle: string | null;
}

export const PROMO_USAGE = `       review promo [list] [--json]
       review promo create <CODE> (--minutes <n> [--expire-days <d>] | --percent <p> | --off <dollars>)
             --uses <n> [--per-account <n>] [--starts <date>] [--ends <date>] [--work] [--note "…"] --yes
       review promo show <CODE> [--json]
       review promo pause|resume <CODE> --yes
       review promo change <CODE> [--ends <date>|never] [--uses <n>] --yes
`;

const DAY = 24 * 60 * 60 * 1000;

/**
 * A date as the command line gives it: a day, in UTC, from its start
 * (or, for an end, through its end: the next day's start); or a time.
 * Undefined for anything else.
 */
export function dateOf(text: string, end: boolean): number | undefined {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (day !== null) {
    const at = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
    const back = new Date(at).toISOString().slice(0, 10);
    if (back !== text.trim()) {
      return undefined;
    }
    return end ? at + DAY : at;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(text.trim())) {
    const at = Date.parse(text.trim());
    return Number.isFinite(at) ? at : undefined;
  }
  return undefined;
}

function whole(text: string | undefined): number | undefined {
  return text !== undefined && /^\d{1,7}$/.test(text.trim())
    ? Number(text.trim())
    : undefined;
}

/** "2027-01-31", the last day a code runs, or its start's day. */
function dayWords(ms: number | null, end: boolean): string {
  if (ms === null) {
    return end ? "no end" : "now";
  }
  const at = end ? ms - 1 : ms;
  const iso = new Date(at).toISOString();
  return ms % DAY === 0 ? iso.slice(0, 10) : iso.slice(0, 16) + "Z";
}

/** "180 free minutes", "20% off a pack", "$2.50 off a pack". */
function gives(s: Summary): string {
  switch (s.kind) {
    case "minutes":
      return `${s.amount} free minutes${s.minutesExpireDays === null ? "" : `, expiring ${s.minutesExpireDays} days after redeeming`}`;
    case "percent":
      return `${s.amount}% off a pack`;
    case "amount":
      return `$${(s.amount / 100).toFixed(s.amount % 100 === 0 ? 0 : 2)} off a pack`;
  }
}

/** One code on one line, then its note, for list and show. */
export function promoLine(s: Summary, now = Date.now()): string {
  const state = s.paused
    ? "paused"
    : s.endsAt !== null && now >= s.endsAt
      ? "ended"
      : s.startsAt !== null && now < s.startsAt
        ? "not started"
        : s.uses.committed + s.uses.reserved >= s.maxUses
          ? "used up"
          : "active";
  const held = s.uses.reserved > 0 ? ` (${s.uses.reserved} held)` : "";
  return (
    `${s.code}  ${state} · ${gives(s)} · ${s.uses.committed} of ${s.maxUses} used${held} · ` +
    `${s.maxPerAccount} per account · ${dayWords(s.startsAt, false)} to ${dayWords(s.endsAt, true)} · ` +
    `work accounts ${s.work ? "yes" : "no"}\n` +
    (s.note === null ? "" : `    ${s.note}\n`)
  );
}

function useLine(u: Use): string {
  const when = new Date(u.reservedAt).toISOString().slice(0, 16) + "Z";
  const who =
    u.personId === ""
      ? "a deleted account"
      : u.handle === null
        ? `${u.personId} (no handle)`
        : `@${u.handle}`;
  return `  ${when}  ${u.state.padEnd(9)}  ${u.purpose.padEnd(8)}  ${who}\n`;
}

/** Runs `review promo …`; answers the exit code. */
export async function promo(
  sub: string | undefined,
  code: string | undefined,
  values: PromoFlags,
  io: PromoIo,
  usage: string,
): Promise<number> {
  const call = (route: string, init: RequestInit = {}) =>
    io.fetch(`${io.origin}/review/promo${route}`, {
      ...init,
      headers: {
        authorization: `Bearer ${io.token}`,
        ...(init.body === undefined
          ? {}
          : { "content-type": "application/json" }),
      },
    });
  const refused = async (r: Response) => {
    io.err(
      r.status === 404 && sub === "list"
        ? "refused: the review routes answer 404 to a wrong token, or where VIZMODE_REVIEW_TOKEN is not set\n"
        : `refused (${r.status}): ${(await r.text()).trim()}\n`,
    );
    return 1;
  };
  const post = (route: string, body: unknown) =>
    call(route, { method: "POST", body: JSON.stringify(body) });
  const command = sub ?? "list";
  if (command === "list") {
    const r = await call("");
    if (!r.ok) {
      return refused(r);
    }
    const { promos } = (await r.json()) as { promos: Summary[] };
    if (values.json === true) {
      io.out(`${JSON.stringify(promos, null, 2)}\n`);
      return 0;
    }
    io.out(
      promos.length === 0
        ? "no codes\n"
        : promos.map((s) => promoLine(s)).join(""),
    );
    return 0;
  }
  if (
    code === undefined ||
    !/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(code.trim())
  ) {
    io.err(`a code: letters, digits and single hyphens\n${usage}`);
    return 2;
  }
  if (command === "show") {
    const r = await post("/show", { code });
    if (!r.ok) {
      return refused(r);
    }
    const shown = (await r.json()) as { promo: Summary; uses: Use[] };
    if (values.json === true) {
      io.out(`${JSON.stringify(shown, null, 2)}\n`);
      return 0;
    }
    io.out(promoLine(shown.promo));
    io.out(
      shown.uses.length === 0
        ? "  no uses yet\n"
        : shown.uses.map(useLine).join(""),
    );
    return 0;
  }
  if (command === "create") {
    const kinds = [
      values.minutes === undefined ? null : "minutes",
      values.percent === undefined ? null : "percent",
      values.off === undefined ? null : "amount",
    ].filter((k) => k !== null);
    if (kinds.length !== 1) {
      io.err(`create: one of --minutes, --percent or --off\n${usage}`);
      return 2;
    }
    const kind = kinds[0]!;
    let amount: number | undefined;
    if (kind === "amount") {
      const m = /^\$?(\d{1,4})(?:\.(\d{2}))?$/.exec((values.off ?? "").trim());
      amount =
        m === null ? undefined : Number(m[1]) * 100 + Number(m[2] ?? "0");
    } else {
      amount = whole(kind === "minutes" ? values.minutes : values.percent);
    }
    if (amount === undefined) {
      io.err(
        kind === "amount"
          ? "--off: dollars, as 2 or 2.50\n"
          : `--${kind}: a whole number\n`,
      );
      return 2;
    }
    const uses = whole(values.uses);
    if (uses === undefined) {
      io.err(
        `create: --uses <n>, how many times it may be used in all\n${usage}`,
      );
      return 2;
    }
    const perAccount =
      values["per-account"] === undefined ? 1 : whole(values["per-account"]);
    const expireDays =
      values["expire-days"] === undefined ? null : whole(values["expire-days"]);
    const startsAt =
      values.starts === undefined ? null : dateOf(values.starts, false);
    const endsAt = values.ends === undefined ? null : dateOf(values.ends, true);
    if (
      perAccount === undefined ||
      expireDays === undefined ||
      startsAt === undefined ||
      endsAt === undefined
    ) {
      io.err(
        "--per-account and --expire-days: whole numbers; --starts and --ends: a day (2027-01-31) or a time\n",
      );
      return 2;
    }
    if (values.yes !== true) {
      io.err("create makes a code anyone may redeem: add --yes\n");
      return 2;
    }
    const r = await post("", {
      code,
      kind,
      amount,
      maxUses: uses,
      maxPerAccount: perAccount,
      startsAt,
      endsAt,
      work: values.work === true,
      note: values.note ?? null,
      minutesExpireDays: expireDays,
    });
    if (!r.ok) {
      return refused(r);
    }
    io.out(`made: ${promoLine((await r.json()) as Summary)}`);
    return 0;
  }
  if (command === "pause" || command === "resume" || command === "change") {
    let change: Record<string, unknown>;
    if (command === "change") {
      const endsAt =
        values.ends === undefined
          ? undefined
          : values.ends.trim() === "never"
            ? null
            : dateOf(values.ends, true);
      const maxUses =
        values.uses === undefined ? undefined : whole(values.uses);
      if (
        (values.ends !== undefined && endsAt === undefined) ||
        (values.uses !== undefined && maxUses === undefined) ||
        (values.ends === undefined && values.uses === undefined)
      ) {
        io.err(`change: --ends <date|never> or --uses <n>, or both\n${usage}`);
        return 2;
      }
      change = {
        ...(endsAt === undefined ? {} : { endsAt }),
        ...(maxUses === undefined ? {} : { maxUses }),
      };
    } else {
      change = { paused: command === "pause" };
    }
    if (values.yes !== true) {
      io.err(`${command} changes a code in production: add --yes\n`);
      return 2;
    }
    const r = await post("/change", { code, ...change });
    if (!r.ok) {
      return refused(r);
    }
    io.out(promoLine((await r.json()) as Summary));
    return 0;
  }
  io.err(`promo: list, create, show, pause, resume or change\n${usage}`);
  return 2;
}
