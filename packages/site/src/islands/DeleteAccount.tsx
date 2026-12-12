/**
 * The Account page's danger zone: deleting the account, which can't be
 * undone, behind a dialog that says what goes and what stays, and asks
 * the person to type their handle before its button wakes (the design
 * system's ConfirmDialog and TextField, on Radix). The page checks the
 * handle again, and the service has the last word: what it refuses
 * comes back in its own sentences, in the dialog. Done, the person is
 * signed out and lands on the home page, which says so quietly.
 */

import { useState } from "react";
import { CheckRow, ConfirmDialog, TextField } from "@vizmode/ui/react";
import { LOST_AGREED, LOST_FIELD, lostWords } from "../credit-words.ts";
import type { Deletion } from "../contract/contract.ts";
import { HANDLE_HOLD_DAYS } from "../contract/handles.ts";
import { UNAVAILABLE, postAccount } from "./account-post.ts";

export interface DeleteAccountProps {
  readonly handle: string;
  /**
   * A work account's, which its organization's Claude connected: the
   * words say what deleting it does, and that using VizMode in Claude
   * again starts a new, empty one.
   */
  readonly work?: boolean;
  /**
   * Minutes they bought or were given, which deleting loses and which
   * aren't refunded (credit-words.ts): said, and acknowledged in the
   * dialog, when there are any.
   */
  readonly minutes?: number;
}

/** Where the home page learns, once, that an account was just deleted. */
export const ACCOUNT_DELETED = "/?account-deleted";

export default function DeleteAccount(props: DeleteAccountProps) {
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [lost, setLost] = useState(false);
  const minutes = props.minutes ?? 0;
  const matches =
    typed.trim().replace(/^@/, "") === props.handle && (minutes === 0 || lost);
  const work = props.work === true;

  const remove = () => {
    if (!matches || busy) {
      return;
    }
    setBusy(true);
    setProblems([]);
    postAccount<Deletion>({
      action: "delete",
      confirm: typed.trim(),
      ...(minutes > 0 ? { [LOST_FIELD.name]: LOST_FIELD.value } : {}),
    })
      .then((outcome) => {
        if (outcome.ok) {
          location.assign(ACCOUNT_DELETED);
          return;
        }
        setProblems(outcome.problems);
        setBusy(false);
      })
      .catch(() => {
        setProblems([UNAVAILABLE]);
        setBusy(false);
      });
  };

  return (
    <div className="vm-setting" data-setting="delete">
      <div className="vm-setting-text">
        <h3 className="vm-setting-name">Delete account</h3>
        <p className="vm-hint">
          {work
            ? "Deletes your work account, its stories and their links. Using VizMode in Claude again starts a new, empty account."
            : "Deletes your stories, your handle and your sign-in, for good."}
        </p>
      </div>
      <div className="vm-setting-actions">
        <button
          type="button"
          className="vm-button"
          data-size="sm"
          data-tone="attention"
          onClick={() => {
            setTyped("");
            setLost(false);
            setProblems([]);
            setAsking(true);
          }}
        >
          Delete account…
        </button>
      </div>
      <ConfirmDialog
        open={asking}
        onOpenChange={(open) => {
          if (!busy) {
            setAsking(open);
          }
        }}
        title="Delete your account?"
        confirm="Delete account"
        destructive
        busy={busy ? "Deleting…" : null}
        confirmDisabled={!matches}
        onConfirm={remove}
      >
        {work ? (
          <>
            <p>Everything of your work account's is deleted at once:</p>
            <ul className="vm-dialog-list">
              <li>every story, with its links and embeds;</li>
              <li>
                your handle, which no one else can take for {HANDLE_HOLD_DAYS}{" "}
                days;
              </li>
              <li>
                this browser's sign-in, and Claude's access to this account.
              </li>
            </ul>
            <p>
              Using VizMode in your organization's Claude again starts a new,
              empty account. Copies others made from your links keep playing.
              This can't be undone.
            </p>
          </>
        ) : (
          <>
            <p>Everything of yours on VizMode is deleted at once:</p>
            <ul className="vm-dialog-list">
              <li>every story, with its links, embeds and gallery page;</li>
              <li>
                your handle, which no one else can take for {HANDLE_HOLD_DAYS}{" "}
                days;
              </li>
              <li>your sign-in, and every AI's access to VizMode;</li>
              <li>
                your voice minutes, and your customer record at Stripe if you
                bought any.
              </li>
            </ul>
            <p>
              Copies others made of your published stories keep playing, with
              the credit their license asks for. This can't be undone.
            </p>
          </>
        )}
        {minutes > 0 && (
          <div className="vm-note" data-tone="attention" data-minutes-lost>
            <p>{lostWords(minutes)}</p>
            <CheckRow checked={lost} onCheckedChange={setLost}>
              {LOST_AGREED}
            </CheckRow>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            remove();
          }}
        >
          <TextField
            label={`To confirm, type ${props.handle}`}
            value={typed}
            onValueChange={setTyped}
            autoComplete="off"
            spellCheck={false}
          />
        </form>
        {problems.length > 0 && (
          <div className="vm-note" data-tone="attention" role="alert">
            {problems.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
