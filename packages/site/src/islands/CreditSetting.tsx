/**
 * The Account page's credit row: the name publishing offers to credit
 * the person by, under a story's Creative Commons license. Their handle
 * unless they give another, so nothing of who they are goes public
 * unless they choose it: a pen name, or their own. A story already
 * published keeps the name it was published under, which the row says.
 *
 * The row shows the account ProfileSettings keeps, never a copy taken
 * as the page loaded, so a credit that is the handle follows the handle
 * the row above changes. Only a name being typed is the row's own, and
 * opening the field starts it from the name shown then.
 */

import { useState } from "react";
import { TextField } from "@vizmode/ui/react";
import type { Account, AccountOutcome } from "../contract/contract.ts";
import { CREDIT_LIMIT, creditOf } from "../contract/licenses.ts";
import { UNAVAILABLE, postAccount } from "./account-post.ts";

export interface CreditSettingProps {
  readonly account: Pick<Account, "handle" | "credit">;
  /** The account as a change answers with it, for every row to show. */
  readonly onAccount: (account: Account) => void;
}

export default function CreditSetting(props: CreditSettingProps) {
  const account = props.account;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = (credit: string | null) => {
    setBusy(true);
    setProblem(null);
    postAccount<AccountOutcome>(
      credit === null
        ? { action: "credit", reset: "handle" }
        : { action: "credit", credit },
    )
      .then((outcome) => {
        if (outcome.ok) {
          props.onAccount(outcome.account);
          setEditing(false);
        } else {
          setProblem(outcome.problems.join(" "));
        }
      })
      .catch(() => setProblem(UNAVAILABLE))
      .finally(() => setBusy(false));
  };

  const shown = account.credit ?? account.handle;
  const valid = creditOf(value) !== null;
  return (
    <div className="vm-setting" data-setting="credit">
      <div className="vm-setting-text">
        <h3 className="vm-setting-name">Credit name</h3>
        <p className="vm-setting-value" data-credit>
          {shown}
          {account.credit === null && (
            <span className="dim"> · your handle</span>
          )}
        </p>
        <p className="vm-hint">
          The name stories you publish are credited by. Stories already
          published keep theirs.
        </p>
      </div>
      {!editing && (
        <div className="vm-setting-actions">
          <button
            type="button"
            className="vm-button"
            data-size="sm"
            onClick={() => {
              setValue(shown);
              setProblem(null);
              setEditing(true);
            }}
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
            if (valid && !busy) {
              save(value);
            }
          }}
        >
          <input type="hidden" name="action" value="credit" />
          <TextField
            label="New credit name"
            name="credit"
            value={value}
            onValueChange={setValue}
            hint="Any name you like: a pen name, your own, or your handle."
            {...(problem === null
              ? {}
              : { status: { tone: "attention", text: problem } })}
            invalid={problem !== null}
            autoComplete="off"
            maxLength={CREDIT_LIMIT}
            autoFocus
          />
          <div className="vm-setting-actions">
            <button
              type="submit"
              className="vm-button"
              data-variant="primary"
              data-size="sm"
              disabled={!valid || busy}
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
            {account.credit !== null && (
              <button
                type="button"
                className="vm-text-button"
                disabled={busy}
                onClick={() => save(null)}
              >
                Use my handle
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
