/**
 * The Account page's plan and usage: the plan the person is on, and how
 * much of this month's voice they have used, with the other work the
 * month counted. Paying is Stripe's pages: Upgrade opens Checkout, by
 * the month or the year where both are offered, and Manage billing
 * opens Stripe's portal, each only while billing is open. While it is
 * not, the section says nothing of paying, and shows the usage alone.
 *
 * Beside Upgrade, quietly, one secondary reason to pay, as the user
 * asked: it keeps VizMode free for everyone, "educators, students,
 * etc." Not the main reason, and never the focus.
 *
 * Each button posts to /account (pages/account.astro), which asks the
 * service for the Stripe page and answers with its address; without
 * script, the post itself is sent on to it.
 */

import { useState } from "react";
import { Progress } from "@vizmode/ui/react";
import type { BillingLink, PlanView } from "../contract/billing.ts";
import {
  canUpgrade,
  count,
  day,
  planWords,
  showsPlan,
  spoken,
} from "../plan-words.ts";
import { UNAVAILABLE, postAccount } from "./account-post.ts";

export interface PlanSettingsProps {
  readonly plan: PlanView;
  /**
   * False for a work account, which is offered no paid plan: its member
   * could lose the account a card pays for the day they leave their
   * organization. The section is then its usage alone.
   */
  readonly paying?: boolean;
}

type Going = "month" | "year" | "portal" | null;

/** A sentence's first letter up: "about 5 minutes" → "About 5 minutes". */
function upper(text: string): string {
  return text.slice(0, 1).toUpperCase() + text.slice(1);
}

/** The month's other work, said where there was any. */
function others(plan: PlanView): string | null {
  const u = plan.usage;
  const parts = [
    u.stories > 0
      ? `${count(u.stories)} ${u.stories === 1 ? "story" : "stories"} begun`
      : null,
    u.exports > 0
      ? `${count(u.exports)} ${u.exports === 1 ? "page" : "pages"} exported`
      : null,
    u.publications > 0 ? `${count(u.publications)} sent to the gallery` : null,
  ].filter((p) => p !== null);
  return parts.length === 0 ? null : parts.join(" · ");
}

export default function PlanSettings({ plan, paying }: PlanSettingsProps) {
  const offered = paying !== false;
  const [going, setGoing] = useState<Going>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const words = planWords(plan);
  const voice = plan.usage.voice;
  const used = voice.used + voice.held;
  const fraction = voice.allowance > 0 ? used / voice.allowance : 0;
  const spent = voice.allowance > 0 && used >= voice.allowance;
  const resets = day(plan.usage.resetsAt);
  const upgrade = offered && canUpgrade(plan);
  // Shown where there is something to say of the plan: paying is open,
  // or it is paid, given, or owed. Otherwise the usage says it all; for
  // an account offered no paid plan, unless one was given.
  const showPlan = offered ? showsPlan(plan) : plan.granted;
  const more = others(plan);

  const go = (to: Exclude<Going, null>) => {
    setGoing(to);
    setProblem(null);
    postAccount<BillingLink>(
      to === "portal"
        ? { action: "portal" }
        : { action: "checkout", interval: to },
    )
      .then((link) => {
        if (link.ok) {
          location.assign(link.url);
          return;
        }
        setProblem(link.reason);
        setGoing(null);
      })
      .catch(() => {
        setProblem(UNAVAILABLE);
        setGoing(null);
      });
  };

  return (
    <>
      {showPlan && (
        <div className="vm-setting" data-setting="plan" data-layout="stacked">
          <div className="vm-setting-text">
            <h3 className="vm-setting-name">Plan</h3>
            <p className="vm-setting-value" data-plan>
              {words.name}
            </p>
            {words.line !== null && <p className="vm-hint">{words.line}</p>}
            {words.attention !== null && (
              <p className="vm-hint" data-tone="attention">
                {words.attention}
              </p>
            )}
            {upgrade && (
              <p className="vm-hint">
                Paying covers what voicing costs, and helps keep VizMode free
                for everyone, educators and students among them.
              </p>
            )}
            {problem !== null && (
              <p className="vm-hint" data-tone="attention" role="alert">
                {problem}
              </p>
            )}
          </div>
          {(upgrade || plan.manageable) && (
            <div className="vm-setting-actions">
              {upgrade && (
                <form
                  className="vm-setting-actions"
                  method="post"
                  action="/account"
                  onSubmit={(e) => e.preventDefault()}
                >
                  <input type="hidden" name="action" value="checkout" />
                  <button
                    type="submit"
                    name="interval"
                    value="month"
                    className="vm-button"
                    data-variant="primary"
                    data-size="sm"
                    disabled={going !== null}
                    onClick={() => go("month")}
                  >
                    {going === "month"
                      ? "Opening…"
                      : plan.yearly
                        ? "Upgrade monthly"
                        : "Upgrade"}
                  </button>
                  {plan.yearly && (
                    <button
                      type="submit"
                      name="interval"
                      value="year"
                      className="vm-button"
                      data-size="sm"
                      disabled={going !== null}
                      onClick={() => go("year")}
                    >
                      {going === "year" ? "Opening…" : "Upgrade yearly"}
                    </button>
                  )}
                </form>
              )}
              {plan.manageable && (
                <form
                  method="post"
                  action="/account"
                  onSubmit={(e) => e.preventDefault()}
                >
                  <input type="hidden" name="action" value="portal" />
                  <button
                    type="submit"
                    className="vm-button"
                    data-size="sm"
                    disabled={going !== null}
                    onClick={() => go("portal")}
                  >
                    {going === "portal" ? "Opening…" : "Manage billing"}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
      <div className="vm-setting" data-setting="voice">
        <div className="vm-setting-text">
          <h3 className="vm-setting-name">Voice this month</h3>
          <p className="vm-setting-value" data-voice>
            {count(used)} of {count(voice.allowance)} characters
          </p>
          <Progress
            fraction={fraction}
            minimum={used > 0 ? 1 : 0}
            label={`Voice this month: ${count(used)} of ${count(voice.allowance)} characters`}
          />
          <p className="vm-hint">
            {used > 0
              ? `${upper(spoken(used))} of narration so far, of ${spoken(voice.allowance)} a month.`
              : `None used yet, of ${spoken(voice.allowance)} of narration a month.`}{" "}
            {spent
              ? `New lines play with captions until ${resets}.`
              : `It starts again on ${resets}.`}
          </p>
          {more !== null && <p className="vm-hint">This month: {more}.</p>}
        </div>
      </div>
    </>
  );
}
