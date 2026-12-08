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
 * A work account, signed in by a link from Claude, shows a Work badge
 * beside the button, and its menu opens on the email Claude vouched
 * for, since a browser is in one account at a time and should always
 * say which.
 */

import { LayoutList, LogOut, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Menu, MenuAction, MenuLabel, MenuSeparator } from "@vizmode/ui/react";
import { HANDLE_CHANGED } from "./account-post.ts";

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
  const work = props.work;
  const named = handle === null ? "Account" : `Account, @${handle}`;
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
            aria-label={work === null ? named : `${named}, work account`}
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
