/**
 * The Account page's handle row: the person's handle, which shows on
 * the stories they share and names their public page, and the way to
 * change it. As they type, the field says at once what is wrong with
 * its form (the contract's handles.ts), and then whether the handle is
 * free, asked of the one index of handles (GET /account/handle);
 * saving asks the index again, which has the last word. The old handle
 * still leads to them for a while, which the row says before and after.
 */

import { useEffect, useRef, useState } from "react";
import type { FieldStatus } from "@vizmode/ui/react";
import { TextField } from "@vizmode/ui/react";
import type {
  Account,
  AccountOutcome,
  HandleCheck,
  HeldHandle,
} from "../contract/contract.ts";
import {
  HANDLE_HOLD_DAYS,
  HANDLE_MAX,
  handleProblem,
  profilePath,
} from "../contract/handles.ts";
import {
  HANDLE_CHANGED,
  UNAVAILABLE,
  dayOf,
  postAccount,
} from "./account-post.ts";

export interface HandleSettingProps {
  readonly account: Pick<Account, "handle" | "previous" | "profile">;
  /** The account as a change answers with it, for every row to show. */
  readonly onAccount: (account: Account) => void;
  /** A work account's, which has no page in the gallery. */
  readonly work?: boolean;
}

/** How long typing rests before the index is asked. */
const ASK_AFTER_MS = 300;

export default function HandleSetting(props: HandleSettingProps) {
  const account = props.account;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(account.handle);
  const [status, setStatus] = useState<FieldStatus | null>(null);
  const [free, setFree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const asked = useRef<AbortController | null>(null);

  // What the field says of the handle as typed: its form at once, then
  // whether it is free, once typing rests.
  useEffect(() => {
    asked.current?.abort();
    setFree(false);
    if (!editing || value === account.handle) {
      setStatus(null);
      return;
    }
    const form = handleProblem(value);
    if (form !== null) {
      setStatus(value === "" ? null : { tone: "attention", text: form });
      return;
    }
    setStatus({ tone: "checking", text: "Checking…" });
    const ask = new AbortController();
    asked.current = ask;
    const timer = setTimeout(() => {
      fetch(`/account/handle?name=${encodeURIComponent(value)}`, {
        signal: ask.signal,
        headers: { accept: "application/json" },
      })
        .then((r) => r.json() as Promise<HandleCheck>)
        .then((check) => {
          if (ask.signal.aborted) {
            return;
          }
          setFree(check.ok);
          setStatus(
            check.ok
              ? { tone: "success", text: `@${value} is available.` }
              : { tone: "attention", text: check.problems.join(" ") },
          );
        })
        .catch(() => {
          if (!ask.signal.aborted) {
            setStatus({ tone: "attention", text: UNAVAILABLE });
          }
        });
    }, ASK_AFTER_MS);
    return () => {
      clearTimeout(timer);
      ask.abort();
    };
  }, [value, editing, account.handle]);

  const open = () => {
    setValue(account.handle);
    setSaved(false);
    setEditing(true);
  };

  const save = () => {
    if (!free || busy) {
      return;
    }
    setBusy(true);
    postAccount<AccountOutcome>({ action: "handle", handle: value })
      .then((outcome) => {
        if (outcome.ok) {
          props.onAccount(outcome.account);
          setEditing(false);
          setSaved(true);
          // The header's account menu names the person by it too.
          window.dispatchEvent(
            new CustomEvent(HANDLE_CHANGED, { detail: outcome.account.handle }),
          );
        } else {
          setFree(false);
          setStatus({ tone: "attention", text: outcome.problems.join(" ") });
        }
      })
      .catch(() => setStatus({ tone: "attention", text: UNAVAILABLE }))
      .finally(() => setBusy(false));
  };

  const previous: readonly HeldHandle[] = account.previous;
  return (
    <div className="vm-setting" data-setting="handle">
      <div className="vm-setting-text">
        <h3 className="vm-setting-name">Handle</h3>
        <p className="vm-setting-value" data-handle>
          {account.profile ? (
            <a className="vm-link" href={profilePath(account.handle)}>
              @{account.handle}
            </a>
          ) : (
            <>@{account.handle}</>
          )}
        </p>
        <p className="vm-hint">
          {props.work === true
            ? "Shown on stories you share by link. Never your name, your email or your organization."
            : "Shown on stories you share, and on your page once one is in the gallery. Never your name or email."}
        </p>
        {previous.map((h) => (
          <p className="vm-hint" key={h.handle}>
            @{h.handle} leads here until {dayOf(h.until)}.
          </p>
        ))}
        {saved && (
          <p className="vm-field-status" data-tone="success" role="status">
            Your handle is now @{account.handle}.
          </p>
        )}
      </div>
      {!editing && (
        <div className="vm-setting-actions">
          <button
            type="button"
            className="vm-button"
            data-size="sm"
            onClick={open}
          >
            Change
          </button>
        </div>
      )}
      {editing && (
        <form
          className="vm-setting-form"
          method="post"
          action="/account"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input type="hidden" name="action" value="handle" />
          <TextField
            label="New handle"
            name="handle"
            prefix="@"
            value={value}
            onValueChange={(v) => setValue(v.toLowerCase())}
            hint={`3 to ${HANDLE_MAX} lowercase letters, digits and single hyphens.`}
            status={status}
            invalid={status?.tone === "attention"}
            autoComplete="off"
            spellCheck={false}
            maxLength={HANDLE_MAX}
            autoFocus
          />
          <p className="vm-hint">
            @{account.handle} will lead to your new handle for{" "}
            {HANDLE_HOLD_DAYS} days, and no one else can take it meanwhile.
          </p>
          <div className="vm-setting-actions">
            <button
              type="submit"
              className="vm-button"
              data-variant="primary"
              data-size="sm"
              disabled={!free || busy}
            >
              {busy ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              className="vm-button"
              data-size="sm"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
