/**
 * The account menu in the site's header, for whoever is signed in: the
 * menu people know behind their mark (the first letter of their handle
 * in a disc), naming them by their handle, never their name or email,
 * since the header is on every page, public ones too. Then where to go,
 * My stories and Account, and Sign out (the design system's Menu, on
 * Radix).
 *
 * Signing out is a form posted to vizmode-auth's /signout, which only
 * a post from this site can do: the menu submits the form beside it.
 *
 * While the person's voice minutes are low or out, a dot on the
 * avatar's shoulder, blue or orange, and a Voice minutes row first in
 * the menu, saying how many are left or until when there are none,
 * which leads to Account's minutes: the reminder that lasts, on every
 * page, for someone who passed on buying and comes back days later
 * (packages/site/design/upgrade/DECISIONS.md). It follows the Account
 * page's own changes at once (MINUTES_CHANGED).
 *
 * "Narrate new beats", a switch, is the menu's one setting, since it
 * decides what new beats spend: on unless the person turns it off, when
 * new beats show captions and spend nothing. It sits with Voice minutes
 * above where to go, and follows the Account page's own changes at
 * once (NARRATE_CHANGED), as that page follows its.
 *
 * A work account, signed in by a link from Claude, shows a Work badge
 * beside the button, and its menu opens on the email Claude vouched
 * for, since a browser is in one account at a time and should always
 * say which.
 */

import {
  AudioLines,
  Captions,
  LayoutList,
  LogOut,
  UserRound,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Menu,
  MenuAction,
  MenuLabel,
  MenuSeparator,
  MenuSwitch,
} from "@vizmode/ui/react";
import type { CreditsView } from "../contract/billing.ts";
import type { MenuMinutes } from "../credit-words.ts";
import { narrateNewMenuHint } from "../credit-words.ts";
import {
  HANDLE_CHANGED,
  MINUTES_CHANGED,
  NARRATE_CHANGED,
  postAccount,
} from "./account-post.ts";

export interface AccountMenuProps {
  /** The signed-in person's handle (the contract's handles.ts); null if the service didn't say. */
  readonly handle: string | null;
  /** Where Sign out posts, and where it returns to (session.ts's signOut). */
  readonly signOut: { readonly action: string; readonly returnTo: string };
  /**
   * A work account's, signed in by a link from their organization's
   * Claude: the email Claude vouched for, which the menu opens on, and
   * a Work badge beside the button says which account this browser is
   * in. Null for a personal account.
   */
  readonly work: { readonly email: string } | null;
  /** The voice minutes' badge and row, while low or out; else null. */
  readonly minutes?: MenuMinutes | null;
  /**
   * "Narrate new beats" as the person last set it; null where the
   * service didn't say, when the menu leaves it to the Account page.
   */
  readonly narrateNew?: boolean | null;
}

export default function AccountMenu(props: AccountMenuProps) {
  const form = useRef<HTMLFormElement>(null);
  const [handle, setHandle] = useState(props.handle);
  // Changed on the Account page, it names them by the new one at once.
  useEffect(() => {
    const changed = (e: Event) => {
      const next = (e as CustomEvent<unknown>).detail;
      if (typeof next === "string") {
        setHandle(next);
      }
    };
    window.addEventListener(HANDLE_CHANGED, changed);
    return () => window.removeEventListener(HANDLE_CHANGED, changed);
  }, []);
  const [minutes, setMinutes] = useState(props.minutes ?? null);
  // Bought or redeemed on the Account page, the badge follows at once.
  useEffect(() => {
    const changed = (e: Event) => {
      const next = (e as CustomEvent<MenuMinutes | null>).detail;
      setMinutes(next ?? null);
    };
    window.addEventListener(MINUTES_CHANGED, changed);
    return () => window.removeEventListener(MINUTES_CHANGED, changed);
  }, []);
  const [narrateNew, setNarrateNew] = useState(props.narrateNew ?? null);
  const [turning, setTurning] = useState(false);
  // Turned on the Account page, the menu's switch follows at once.
  useEffect(() => {
    const changed = (e: Event) => {
      const next = (e as CustomEvent<unknown>).detail;
      if (typeof next === "boolean") {
        setNarrateNew(next);
      }
    };
    window.addEventListener(NARRATE_CHANGED, changed);
    return () => window.removeEventListener(NARRATE_CHANGED, changed);
  }, []);
  // Shown as the service took it, once it has; a post that fails leaves
  // it as it was.
  const turn = (on: boolean) => {
    setTurning(true);
    postAccount<CreditsView>({ action: "narrate", on: on ? "on" : "off" })
      .then((c) => {
        if (typeof c.narrateNew === "boolean") {
          setNarrateNew(c.narrateNew);
          window.dispatchEvent(
            new CustomEvent(NARRATE_CHANGED, { detail: c.narrateNew }),
          );
        }
      })
      .catch(() => undefined)
      .finally(() => setTurning(false));
  };
  const work = props.work;
  const named = [
    handle === null ? "Account" : `Account, @${handle}`,
    work === null ? null : "work account",
    minutes === null
      ? null
      : minutes.state === "out"
        ? "out of voice minutes"
        : "voice minutes low",
  ]
    .filter((p) => p !== null)
    .join(", ");
  return (
    <span className="account-menu">
      {work !== null && (
        <span className="vm-badge" aria-hidden>
          Work
        </span>
      )}
      <Menu
        align="end"
        className="vm-menu-whose"
        trigger={
          <button
            type="button"
            className="vm-avatar-button"
            aria-label={named}
            {...(minutes === null ? {} : { "data-minutes": minutes.state })}
          >
            <span className="vm-avatar" aria-hidden>
              {handle === null ? <UserRound /> : handle.slice(0, 1)}
            </span>
          </button>
        }
      >
        {work !== null ? (
          <>
            <MenuLabel>
              {work.email === "" ? "Work account" : work.email}
            </MenuLabel>
            <MenuLabel>Work account, through Claude</MenuLabel>
          </>
        ) : (
          handle !== null && <MenuLabel>@{handle}</MenuLabel>
        )}
        {minutes !== null && (
          <MenuAction
            icon={<AudioLines aria-hidden />}
            href="/account#minutes"
            hint={minutes.hint}
          >
            Voice minutes
          </MenuAction>
        )}
        {narrateNew !== null && (
          <MenuSwitch
            icon={<Captions aria-hidden />}
            checked={narrateNew}
            busy={turning}
            hint={narrateNewMenuHint(narrateNew)}
            onCheckedChange={turn}
          >
            Narrate new beats
          </MenuSwitch>
        )}
        {(minutes !== null || narrateNew !== null) && <MenuSeparator />}
        <MenuAction icon={<LayoutList aria-hidden />} href="/mine">
          My stories
        </MenuAction>
        <MenuAction icon={<UserRound aria-hidden />} href="/account">
          Account
        </MenuAction>
        <MenuSeparator />
        <MenuAction
          icon={<LogOut aria-hidden />}
          onSelect={() => form.current?.requestSubmit()}
        >
          Sign out
        </MenuAction>
      </Menu>
      <form ref={form} method="post" action={props.signOut.action} hidden>
        <input type="hidden" name="return_to" value={props.signOut.returnTo} />
      </form>
    </span>
  );
}
