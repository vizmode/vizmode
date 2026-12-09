/**
 * The Account page's voice minutes: what is left of this month's free
 * minutes and when they refill, the minutes bought, and, where buying
 * is open to the person, the packs to buy, auto top-up, and a short
 * history of purchases. Words are credit-words.ts's.
 *
 * Buying is Stripe's own Checkout page: each pack is a button that
 * posts to /account (pages/account.astro), which asks the service for
 * the page and answers with its address; without script, the post
 * itself is sent on to it. Auto top-up's changes post there too, and
 * answer the minutes as they now stand.
 *
 * Beneath the packs, quietly, one secondary reason to buy, as the user
 * asked: it keeps VizMode free for everyone, "educators, students,
 * etc." Not the main reason, and never the focus.
 *
 * While buying isn't open, or for a work account, the section is the
 * minutes alone, and says nothing of paying.
 */

import { useEffect, useState } from "react";
import { Progress, Select, SwitchRow, TextField } from "@vizmode/ui/react";
import type {
  BillingLink,
  CreditsOutcome,
  CreditsView,
} from "../contract/billing.ts";
import {
  ceilingCents,
  day,
  freeFraction,
  freeMinutes,
  historyWords,
  leftWords,
  minutesIn,
  money,
  noticeWords,
  offersBuying,
  outOfMinutes,
  outWords,
  packWords,
  showsMinutes,
  topUpPack,
  topUpSpent,
  topUpWords,
  usageWords,
} from "../credit-words.ts";
import { UNAVAILABLE, postAccount } from "./account-post.ts";

export interface VoiceMinutesProps {
  readonly credits: CreditsView;
  /**
   * False for a work account, which buys nothing: its member could lose
   * the account a card pays for the day they leave their organization.
   */
  readonly paying?: boolean;
  /**
   * Back from Checkout: the minutes arrive when Stripe's webhook says
   * the payment succeeded, a moment from now, so the island asks again
   * until they have.
   */
  readonly awaiting?: boolean;
}

/** How often, and how many times, to ask again after Checkout. */
const AWAIT_MS = 2000;
const AWAIT_TRIES = 15;

export default function VoiceMinutes(props: VoiceMinutesProps) {
  const paying = props.paying !== false;
  const [credits, setCredits] = useState(props.credits);
  const [going, setGoing] = useState<string | null>(null);
  const [buyProblem, setBuyProblem] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);

  // Back from Checkout: ask until the purchase shows in the history.
  useEffect(() => {
    if (props.awaiting !== true) {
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
  }, [props.awaiting, props.credits]);

  const buy = (pack: string) => {
    setGoing(pack);
    setBuyProblem(null);
    postAccount<BillingLink>({ action: "buy", pack })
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
  const showBought = showsMinutes(credits, paying);
  const free = freeMinutes(credits);
  const out = outOfMinutes(credits);
  const usage = usageWords(credits);
  const perMinute = credits.charsPerMinute;
  const bought = minutesIn(credits.bought, perMinute);

  return (
    <>
      <div className="vm-setting" data-setting="minutes" data-layout="stacked">
        <div className="minutes-summary">
          {free.allowance > 0 && (
            <div className="minutes-stat" data-minutes="free">
              <h3 className="vm-setting-name">Free this month</h3>
              <p className="minutes-figure" data-free-left>
                <span className="minutes-number">
                  {leftWords(credits.free.left, perMinute) === "under a minute"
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
              <p className="vm-hint">Refills on {day(credits.refillsAt)}.</p>
            </div>
          )}
          {(showBought || free.allowance === 0) && (
            <div className="minutes-stat" data-minutes="bought">
              <h3 className="vm-setting-name">Bought</h3>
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
          <p className="vm-hint" data-tone="attention" data-out>
            {outWords(credits, paying)}
          </p>
        )}
        {usage !== null && <p className="vm-hint">{usage}</p>}
      </div>

      {buying && (
        <div className="vm-setting" data-setting="buy" data-layout="stacked">
          <div className="vm-setting-text">
            <h3 className="vm-setting-name">Buy minutes</h3>
            <p className="vm-hint">
              Paid once through Stripe. Nothing renews, and bought minutes never
              expire.
            </p>
          </div>
          <form
            className="minutes-packs"
            method="post"
            action="/account"
            onSubmit={(e) => e.preventDefault()}
          >
            <input type="hidden" name="action" value="buy" />
            {credits.packs.map((p) => (
              <button
                key={p.id}
                type="submit"
                name="pack"
                value={p.id}
                className="minutes-pack"
                disabled={going !== null}
                onClick={() => buy(p.id)}
              >
                <span className="minutes-pack-minutes">
                  <span className="vm-visually-hidden">Buy </span>
                  {going === p.id ? "Opening…" : `${p.minutes} minutes`}
                </span>
                <span className="minutes-pack-price">
                  <span className="vm-visually-hidden">for </span>
                  {money(p.cents)}
                </span>
              </button>
            ))}
          </form>
          {buyProblem !== null && (
            <p className="vm-hint" data-tone="attention" role="alert">
              {buyProblem}
            </p>
          )}
          <p className="vm-hint minutes-why">
            Buying minutes also helps keep VizMode free for everyone, educators
            and students among them.
          </p>
        </div>
      )}

      {buying && <AutoTopUp credits={credits} onChange={setCredits} />}

      {credits.history.length > 0 && (
        <div
          className="vm-setting"
          data-setting="history"
          data-layout="stacked"
        >
          <h3 className="vm-setting-name">History</h3>
          {arrived && (
            <p className="vm-hint" role="status">
              Your minutes are here.
            </p>
          )}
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
    </>
  );
}

interface AutoTopUpProps {
  readonly credits: CreditsView;
  readonly onChange: (credits: CreditsView) => void;
}

/**
 * Auto top-up: a switch, and while it is on, its pack and monthly
 * limit. Off until a purchase saves a card with Stripe; a notice, when
 * one stands, in the attention tone.
 */
function AutoTopUp({ credits, onChange }: AutoTopUpProps) {
  const a = credits.autoTopUp;
  const [pack, setPack] = useState(topUpPack(credits)?.id ?? "");
  const [limit, setLimit] = useState(String(a.ceilingCents / 100));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const notice = noticeWords(credits.notice, credits);
  const spent = topUpSpent(credits);
  const dirty =
    pack !== (topUpPack(credits)?.id ?? "") ||
    ceilingCents(limit) !== a.ceilingCents;

  const save = (on: boolean) => {
    setBusy(true);
    setProblem(null);
    const cents = ceilingCents(limit);
    postAccount<CreditsOutcome>({
      action: "autotopup",
      on: on ? "on" : "off",
      pack,
      ceiling: Number.isNaN(cents) ? limit : String(cents / 100),
    })
      .then((outcome) => {
        if (outcome.ok) {
          onChange(outcome.credits);
          setLimit(String(outcome.credits.autoTopUp.ceilingCents / 100));
        } else {
          setProblem(outcome.reason);
        }
      })
      .catch(() => setProblem(UNAVAILABLE))
      .finally(() => setBusy(false));
  };

  return (
    <div className="vm-setting" data-setting="autotopup" data-layout="stacked">
      <SwitchRow
        label="Auto top-up"
        hint={topUpWords(credits)}
        checked={a.on}
        onCheckedChange={(on) => save(on)}
        disabled={!a.cardSaved || busy}
        busy={busy}
      />
      {notice !== null && (
        <p className="vm-hint" data-tone="attention" data-notice>
          {notice}
        </p>
      )}
      {a.on && (
        <form
          className="minutes-topup"
          onSubmit={(e) => {
            e.preventDefault();
            save(true);
          }}
        >
          <Select
            label="Pack"
            value={pack}
            options={credits.packs.map((p) => ({
              value: p.id,
              label: packWords(p),
            }))}
            onValueChange={setPack}
          />
          <TextField
            label="Monthly limit"
            prefix="$"
            value={limit}
            onValueChange={setLimit}
            maxLength={5}
            autoComplete="off"
            invalid={Number.isNaN(ceilingCents(limit))}
          />
          <button type="submit" className="vm-button" disabled={!dirty || busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </form>
      )}
      {spent !== null && <p className="vm-hint">{spent}</p>}
      {problem !== null && (
        <p className="vm-hint" data-tone="attention" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
