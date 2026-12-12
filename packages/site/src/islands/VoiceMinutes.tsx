/**
 * The Account page's voice minutes: what is left of this month's free
 * minutes and when they refill, the minutes bought, and, where buying
 * is open to the person, the packs to buy and a short history of
 * purchases. Words are credit-words.ts's.
 *
 * While the minutes are low, the free minutes' hint says about how many
 * stories are left; once they are out, a calm line beneath says new
 * lines show captions until they refill or more are bought, and that
 * the person can narrate those lines later from their story's captions
 * button, since they are never voiced on their own (notebooks/costs.md).
 * There is no auto top-up:
 * billing moves to Stripe Managed Payments (#182), which drops it, and
 * the low state's reminders take its place. Back from Checkout, the
 * note over the card says the minutes are on their way, then that they
 * are here; and as the minutes change, the header's account menu
 * follows (MINUTES_CHANGED).
 *
 * Buying is Stripe's own Checkout page: each pack is a button that
 * posts to /account (pages/account.astro), which asks the service for
 * the page and answers with its address; without script, the post
 * itself is sent on to it.
 *
 * Beneath the packs, quietly, one secondary reason to buy, as the user
 * asked: it keeps VizMode free for everyone, "educators, students,
 * etc." Not the main reason, and never the focus.
 *
 * While buying isn't open, or for a work account, the section is the
 * minutes alone, and says nothing of paying.
 *
 * "Narrate new beats" (NarrateNew), beneath the minutes, is on unless
 * the person turns it off: then new beats show captions and spend
 * nothing, and a story is narrated by hand from its captions button.
 *
 * "Have a code?" takes a promo code (CodeField): free minutes are added
 * at once, and a discount is applied at the pack choice, each pack
 * showing its price with it. Where packs are offered the field sits
 * beneath them, since that is where a discount is used; elsewhere it
 * is a row of its own. It is one field for both kinds, so no one has
 * to know which kind their code is.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Progress, SubmitSwitch, TextField } from "@vizmode/ui/react";
import type {
  BillingLink,
  CodeOutcome,
  CreditsView,
} from "../contract/billing.ts";
import type { AppliedCode } from "../credit-words.ts";
import {
  appliedWords,
  boughtWords,
  creditsMenu,
  expiringWords,
  freeFraction,
  freeHint,
  freeMinutes,
  historyWords,
  keptTitle,
  leftWords,
  minutesIn,
  money,
  narrateNewHint,
  offersBuying,
  outOfMinutes,
  outWords,
  priceWith,
  redeemedWords,
  showsKept,
  usageWords,
} from "../credit-words.ts";
import {
  MINUTES_CHANGED,
  NARRATE_CHANGED,
  UNAVAILABLE,
  postAccount,
} from "./account-post.ts";

export interface VoiceMinutesProps {
  readonly credits: CreditsView;
  /**
   * False for a work account, which buys nothing: its member could lose
   * the account a card pays for the day they leave their organization.
   */
  readonly paying?: boolean;
  /**
   * Back from Checkout (`?billing=`): `done`, the minutes arrive when
   * Stripe's webhook says the payment succeeded, a moment from now, so
   * the island asks again until they have; `cancelled`, nothing was
   * charged.
   */
  readonly returned?: "done" | "cancelled" | null;
}

/** How often, and how many times, to ask again after Checkout. */
const AWAIT_MS = 2000;
const AWAIT_TRIES = 15;

export default function VoiceMinutes(props: VoiceMinutesProps) {
  const paying = props.paying !== false;
  const awaiting = props.returned === "done";
  const [credits, setCredits] = useState(props.credits);
  // The minutes as they now stand, once changed here, and the header's
  // badge with them.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.dispatchEvent(
      new CustomEvent(MINUTES_CHANGED, { detail: creditsMenu(credits) }),
    );
  }, [credits]);
  const [going, setGoing] = useState<string | null>(null);
  const [buyProblem, setBuyProblem] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);
  const [applied, setApplied] = useState<AppliedCode | null>(null);

  // Back from Checkout: ask until the purchase shows in the history.
  useEffect(() => {
    if (!awaiting) {
      return;
    }
    const before = props.credits.history[0]?.at ?? null;
    let tries = 0;
    let stopped = false;
    const ask = () => {
      if (stopped || tries++ >= AWAIT_TRIES) {
        return;
      }
      postAccount<CreditsView>({ action: "credits" })
        .then((c) => {
          if (stopped) {
            return;
          }
          if ((c.history[0]?.at ?? null) !== before) {
            setCredits(c);
            setArrived(true);
            return;
          }
          setTimeout(ask, AWAIT_MS);
        })
        .catch(() => setTimeout(ask, AWAIT_MS));
    };
    const first = setTimeout(ask, AWAIT_MS);
    return () => {
      stopped = true;
      clearTimeout(first);
    };
  }, [awaiting, props.credits]);

  const buy = (pack: string) => {
    setGoing(pack);
    setBuyProblem(null);
    const p = credits.packs.find((x) => x.id === pack);
    const code =
      applied !== null && p !== undefined && priceWith(applied, p) !== null
        ? applied.code
        : "";
    postAccount<BillingLink>({ action: "buy", pack, code })
      .then((link) => {
        if (link.ok) {
          location.assign(link.url);
          return;
        }
        setBuyProblem(link.reason);
        setGoing(null);
      })
      .catch(() => {
        setBuyProblem(UNAVAILABLE);
        setGoing(null);
      });
  };

  const buying = offersBuying(credits, paying);
  const showBought = showsKept(credits, paying);
  const free = freeMinutes(credits);
  const out = outOfMinutes(credits);
  const usage = usageWords(credits);
  const perMinute = credits.charsPerMinute;
  const bought = minutesIn(credits.bought, perMinute);
  const expiring = expiringWords(credits, showBought);
  const redeemed = (o: CodeOutcome) => {
    if (!o.ok) {
      return;
    }
    if (o.kind === "minutes") {
      setCredits(o.credits);
    } else {
      setApplied(o);
      setBuyProblem(null);
    }
  };

  return (
    <>
      {props.returned === "cancelled" && (
        <p className="vm-note" role="status" data-billing-returned>
          Checkout was cancelled, and nothing was charged.
        </p>
      )}
      {awaiting && (
        <p className="vm-note" role="status" data-billing-returned>
          {arrived
            ? boughtWords(
                credits.history[0]?.minutes ?? null,
                credits.narrateNew,
              )
            : "Thank you. Your minutes appear here as soon as Stripe confirms the payment, usually within a minute."}
        </p>
      )}
      <div className="vm-settings-card">
        <div
          className="vm-setting"
          data-setting="minutes"
          data-layout="stacked"
        >
          <div className="minutes-summary">
            {free.allowance > 0 && (
              <div className="minutes-stat" data-minutes="free">
                <h3 className="vm-setting-name">Free this month</h3>
                <p className="minutes-figure" data-free-left>
                  <span className="minutes-number">
                    {leftWords(credits.free.left, perMinute) ===
                    "under a minute"
                      ? "<1"
                      : free.left}
                  </span>{" "}
                  <span className="minutes-unit">
                    of {free.allowance} minutes left
                  </span>
                </p>
                <Progress
                  fraction={1 - freeFraction(credits)}
                  minimum={0}
                  label={`Free minutes left this month: ${leftWords(credits.free.left, perMinute)} of ${free.allowance}`}
                />
                <p className="vm-hint">{freeHint(credits)}</p>
              </div>
            )}
            {expiring !== null && (
              <div className="minutes-stat" data-minutes="expiring">
                <h3 className="vm-setting-name">From codes</h3>
                <p className="minutes-figure" data-expiring>
                  <span className="minutes-number">{expiring.minutes}</span>{" "}
                  <span className="minutes-unit">
                    {expiring.minutes === 1 ? "minute" : "minutes"}
                  </span>
                </p>
                <p className="vm-hint">{expiring.hint}</p>
              </div>
            )}
            {showBought && (
              <div className="minutes-stat" data-minutes="bought">
                <h3 className="vm-setting-name">{keptTitle(credits)}</h3>
                <p className="minutes-figure" data-bought>
                  <span className="minutes-number">{bought}</span>{" "}
                  <span className="minutes-unit">
                    {bought === 1 ? "minute" : "minutes"}
                  </span>
                </p>
                <p className="vm-hint">
                  {free.allowance > 0
                    ? "Never expire. Used after your free minutes."
                    : "Never expire."}
                </p>
              </div>
            )}
          </div>
          {out && (
            <p className="vm-hint" data-out>
              {outWords(credits, paying)}
            </p>
          )}
          {usage !== null && <p className="vm-hint">{usage}</p>}
        </div>

        <NarrateNew
          on={credits.narrateNew}
          onChanged={(on) => setCredits((c) => ({ ...c, narrateNew: on }))}
        />

        {buying && (
          <div className="vm-setting" data-setting="buy" data-layout="stacked">
            <div className="vm-setting-text">
              <h3 className="vm-setting-name">Buy minutes</h3>
              <p className="vm-hint">
                Paid once through Stripe. Nothing renews, and bought minutes
                never expire.
              </p>
            </div>
            <form
              className="minutes-packs"
              method="post"
              action="/account"
              onSubmit={(e) => e.preventDefault()}
            >
              <input type="hidden" name="action" value="buy" />
              {applied !== null && (
                <input type="hidden" name="code" value={applied.code} />
              )}
              {credits.packs.map((p) => {
                const cut = priceWith(applied, p);
                return (
                  <button
                    key={p.id}
                    type="submit"
                    name="pack"
                    value={p.id}
                    className="minutes-pack"
                    data-discounted={cut === null ? undefined : ""}
                    disabled={going !== null}
                    onClick={() => buy(p.id)}
                  >
                    <span className="minutes-pack-minutes">
                      <span className="vm-visually-hidden">Buy </span>
                      {going === p.id ? "Opening…" : `${p.minutes} minutes`}
                    </span>
                    <span className="minutes-pack-price">
                      <span className="vm-visually-hidden">for </span>
                      {cut === null ? (
                        money(p.cents)
                      ) : (
                        // With the code first, then the price without it,
                        // struck: read as "for $8 instead of $10".
                        <>
                          <span className="minutes-pack-now">{money(cut)}</span>
                          <span className="vm-visually-hidden">
                            {" "}
                            instead of
                          </span>{" "}
                          <s className="minutes-pack-was">{money(p.cents)}</s>
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </form>
            {applied !== null && (
              <p className="minutes-applied" data-applied>
                <span className="minutes-applied-code">
                  {appliedWords(applied)}
                </span>
                <button
                  type="button"
                  className="vm-text-button"
                  disabled={going !== null}
                  onClick={() => setApplied(null)}
                >
                  Remove
                </button>
              </p>
            )}
            {buyProblem !== null && (
              <p className="vm-hint" data-tone="attention" role="alert">
                {buyProblem}
              </p>
            )}
            {applied === null && (
              <CodeField variant="inline" onRedeemed={redeemed} />
            )}
            <p className="vm-hint minutes-why">
              Buying minutes also helps keep VizMode free for everyone,
              educators and students among them.
            </p>
          </div>
        )}

        {!buying && <CodeField variant="row" onRedeemed={redeemed} />}

        {credits.history.length > 0 && (
          <div
            className="vm-setting"
            data-setting="history"
            data-layout="stacked"
          >
            <h3 className="vm-setting-name">History</h3>
            <ul className="minutes-history">
              {credits.history.map((item, i) => {
                const w = historyWords(item);
                return (
                  <li key={`${item.at}-${i}`} data-kind={item.kind}>
                    <span className="minutes-history-what">
                      <span>{w.what}</span>
                      <span className="vm-hint">{w.when}</span>
                    </span>
                    <span className="minutes-history-minutes">{w.minutes}</span>
                    <span className="minutes-history-amount">
                      {w.amount ?? ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}

interface CodeFieldProps {
  /**
   * `inline`, beneath the packs, opened by a quiet "Have a code?";
   * `row`, a setting of its own, where no packs are offered.
   */
  readonly variant: "inline" | "row";
  /** A code that did something: minutes added, or a discount to apply. */
  readonly onRedeemed: (outcome: CodeOutcome) => void;
}

/**
 * "Have a code?": a field for a promo code, posted to /account. Free
 * minutes are added at once and said; a discount is handed up to apply
 * at the pack choice; a refusal is said in the field, in the
 * service's own words. Each try is named (`attempt`), and a try of the
 * same code sent again, after its answer was lost, keeps its name, so
 * the service answers it again rather than redeeming it twice.
 */
function CodeField({ variant, onRedeemed }: CodeFieldProps) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const attempt = useRef<{ code: string; id: string } | null>(null);
  const trimmed = code.trim();

  const redeem = () => {
    if (trimmed === "" || busy) {
      return;
    }
    if (attempt.current?.code !== trimmed) {
      attempt.current = { code: trimmed, id: crypto.randomUUID() };
    }
    setBusy(true);
    setProblem(null);
    setDone(null);
    postAccount<CodeOutcome>({
      action: "redeem",
      code: trimmed,
      attempt: attempt.current.id,
    })
      .then((outcome) => {
        if (!outcome.ok) {
          setProblem(outcome.reason);
          return;
        }
        attempt.current = null;
        onRedeemed(outcome);
        setDone(redeemedWords(outcome));
        setCode("");
        setOpen(false);
      })
      .catch(() => setProblem(UNAVAILABLE))
      .finally(() => setBusy(false));
  };

  const form = (
    <form
      className="vm-setting-form minutes-code"
      method="post"
      action="/account"
      onSubmit={(e) => {
        e.preventDefault();
        redeem();
      }}
    >
      <input type="hidden" name="action" value="redeem" />
      <TextField
        label="Code"
        name="code"
        value={code}
        onValueChange={(v) => {
          setCode(v);
          setProblem(null);
        }}
        {...(problem === null
          ? {}
          : { status: { tone: "attention", text: problem } })}
        invalid={problem !== null}
        autoComplete="off"
        spellCheck={false}
        maxLength={40}
        autoFocus
      />
      <div className="vm-setting-actions">
        <button
          type="submit"
          className="vm-button"
          data-variant="primary"
          data-size="sm"
          disabled={trimmed === "" || busy}
        >
          {busy ? "Checking…" : "Redeem"}
        </button>
        <button
          type="button"
          className="vm-button"
          data-size="sm"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setProblem(null);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );

  const said =
    done === null ? null : (
      <p className="vm-hint" role="status" data-redeemed>
        {done}
      </p>
    );

  if (variant === "inline") {
    return (
      <div className="minutes-code-inline" data-setting="code">
        {open ? (
          form
        ) : (
          <button
            type="button"
            className="vm-text-button"
            onClick={() => {
              setOpen(true);
              setDone(null);
            }}
          >
            Have a code?
          </button>
        )}
        {said}
      </div>
    );
  }
  return (
    <div className="vm-setting" data-setting="code">
      <div className="vm-setting-text">
        <h3 className="vm-setting-name">Have a code?</h3>
        <p className="vm-hint">
          A code from VizMode gives free minutes, or takes money off a pack.
        </p>
        {said}
      </div>
      {open ? (
        form
      ) : (
        <div className="vm-setting-actions">
          <button
            type="button"
            className="vm-button"
            data-size="sm"
            onClick={() => {
              setOpen(true);
              setDone(null);
            }}
          >
            Enter a code
          </button>
        </div>
      )}
    </div>
  );
}

interface NarrateNewProps {
  readonly on: boolean;
  /** The setting as the service took it, here or in the account menu. */
  readonly onChanged: (on: boolean) => void;
}

/**
 * "Narrate new beats", a switch beside its words. A form that posts to
 * /account, so it works before script arrives: its switch is the form's
 * button, sending the setting it turns to. With script, it posts the
 * same and shows the setting once the service has taken it, telling
 * the account menu (NARRATE_CHANGED), and follows the menu's changes.
 */
function NarrateNew({ on, onChanged }: NarrateNewProps) {
  const name = useId();
  const hint = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const changedRef = useRef(onChanged);
  changedRef.current = onChanged;
  useEffect(() => {
    const changed = (e: Event) => {
      const next = (e as CustomEvent<unknown>).detail;
      if (typeof next === "boolean") {
        changedRef.current(next);
      }
    };
    window.addEventListener(NARRATE_CHANGED, changed);
    return () => window.removeEventListener(NARRATE_CHANGED, changed);
  }, []);
  const turn = () => {
    if (busy) {
      return;
    }
    const next = !on;
    setBusy(true);
    setProblem(null);
    postAccount<CreditsView | { readonly error?: string }>({
      action: "narrate",
      on: next ? "on" : "off",
    })
      .then((c) => {
        if (!("narrateNew" in c)) {
          setProblem(UNAVAILABLE);
          return;
        }
        onChanged(c.narrateNew);
        window.dispatchEvent(
          new CustomEvent(NARRATE_CHANGED, { detail: c.narrateNew }),
        );
      })
      .catch(() => setProblem(UNAVAILABLE))
      .finally(() => setBusy(false));
  };
  return (
    <form
      className="vm-setting"
      data-setting="narrate"
      data-layout="switch"
      method="post"
      action="/account"
      onSubmit={(e) => {
        e.preventDefault();
        turn();
      }}
    >
      <input type="hidden" name="action" value="narrate" />
      <div className="vm-setting-text">
        <h3 className="vm-setting-name" id={name}>
          Narrate new beats
        </h3>
        <p className="vm-hint" id={hint} aria-live="polite">
          {narrateNewHint(on)}
        </p>
        {problem !== null && (
          <p className="vm-hint" data-tone="attention" role="alert">
            {problem}
          </p>
        )}
      </div>
      <SubmitSwitch
        checked={on}
        name="on"
        labelledBy={name}
        describedBy={hint}
        busy={busy}
      />
    </form>
  );
}
