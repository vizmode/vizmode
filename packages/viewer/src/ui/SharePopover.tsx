/**
 * Share, in the view's own bar, for a story with a page on VizMode's
 * site: a popover over the player, never a trip to the site for what
 * people share most. In the order they reach for it:
 *
 * - the story's link, with Copy;
 * - whether anyone with the link may watch, a switch, saying beneath
 *   what that means now;
 * - the embed code, with Copy, once there is something an embed can
 *   play (shared, or in the gallery);
 * - and, quietly, the story's page on the site, for downloads and
 *   publishing, which open there with its share sheet showing.
 *
 * What stands is the service's to say (share.ts): the popover asks each
 * time it opens, shows the switch's new position while the service
 * answers, and puts it back with the service's own words if it refuses.
 * Copying goes as far as the host's frame allows (copy.ts), and where
 * nothing may be copied, leaves the text selected and says how.
 */

import {
  Check,
  Code2,
  ExternalLink,
  Globe,
  Link2,
  Lock,
  Share2,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Popover, Switch, Tooltip } from "radix-ui";
import type { Copied } from "../copy.ts";
import { copyHint, copyText, selectAll } from "../copy.ts";
import type { Sharing } from "../share.ts";
import { Refused } from "../share.ts";
import type { UiActions } from "./store.ts";

/** How long a Copy button says "Copied". */
const SAID_MS = 1800;

/** What the popover says when the service could not be reached at all. */
const UNREACHABLE = "VizMode didn't answer. Try again in a moment.";

type Standing =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly sharing: Sharing }
  | { readonly kind: "failed"; readonly message: string };

export function SharePopover({
  site,
  disabled,
  actions,
}: {
  /** The site's name, as "vizmode.ai". */
  site: string;
  disabled: boolean;
  actions: UiActions;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [standing, setStanding] = useState<Standing>({ kind: "loading" });
  /** The switch's position while the service has yet to answer. */
  const [pending, setPending] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [embed, setEmbed] = useState<string | null>(null);
  // Asked afresh each time it opens: the site may have changed it.
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    let live = true;
    setStanding((s) => (s.kind === "ready" ? s : { kind: "loading" }));
    actions.sharing().then(
      (sharing) => live && setStanding({ kind: "ready", sharing }),
      (e: unknown) =>
        live && setStanding({ kind: "failed", message: wordsOf(e) }),
    );
    return () => {
      live = false;
    };
  }, [open, asked, actions]);
  const sharing = standing.kind === "ready" ? standing.sharing : null;
  const embeddable = sharing !== null && (sharing.shared || sharing.published);
  useEffect(() => {
    if (!open || !embeddable) {
      setEmbed(null);
      return undefined;
    }
    let live = true;
    actions.embedCode().then(
      (code) => live && setEmbed(code),
      () => live && setEmbed(null),
    );
    return () => {
      live = false;
    };
  }, [open, embeddable, actions]);

  const setShared = (on: boolean) => {
    setPending(on);
    setProblem(null);
    actions
      .setShared(on)
      .then(
        (now) => setStanding({ kind: "ready", sharing: now }),
        (e: unknown) => setProblem(wordsOf(e)),
      )
      .finally(() => setPending(null));
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setProblem(null);
        }
      }}
    >
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <Popover.Trigger
            className="icon-button"
            aria-label="Share"
            disabled={disabled}
          >
            <Share2 />
          </Popover.Trigger>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content className="tooltip" side="top" sideOffset={6}>
            Share
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
      <Popover.Portal>
        <Popover.Content
          className="share"
          aria-label="Share"
          side="top"
          align="end"
          sideOffset={6}
          collisionPadding={8}
          // The link's Copy is what most come for: focus starts there,
          // not on the field, which would select it.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement)
              .querySelector<HTMLElement>(".share-copy button")
              ?.focus({ preventScroll: true });
          }}
        >
          {standing.kind === "failed" ? (
            <div className="share-failed" role="alert">
              <p>{standing.message}</p>
              <button
                type="button"
                className="share-button"
                onClick={() => setAsked((n) => n + 1)}
              >
                Try again
              </button>
            </div>
          ) : (
            <>
              <CopyRow
                label="Link"
                what="the link"
                icon={<Link2 aria-hidden />}
                value={sharing?.url ?? null}
                {...(sharing === null
                  ? {}
                  : { shown: sharing.url.replace(/^https?:\/\//, "") })}
                primary
              />
              <Access
                sharing={sharing}
                pending={pending}
                onChange={setShared}
              />
              {problem === null ? null : (
                <p className="share-problem" role="alert">
                  {problem}
                </p>
              )}
              {!embeddable ? null : (
                <CopyRow
                  label="Embed"
                  what="the embed code"
                  icon={<Code2 aria-hidden />}
                  value={embed}
                />
              )}
            </>
          )}
          <button
            type="button"
            className="share-more"
            onClick={() => {
              actions.openShareSite();
              setOpen(false);
            }}
          >
            <span>More on {site}</span>
            <span className="share-more-why">Download, publish</span>
            <ExternalLink aria-hidden />
          </button>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * Who may watch: the switch for anyone with the link, and beneath it
 * what that means as things stand.
 */
function Access({
  sharing,
  pending,
  onChange,
}: {
  sharing: Sharing | null;
  pending: boolean | null;
  onChange: (on: boolean) => void;
}): ReactNode {
  const id = useId();
  const on = pending ?? sharing?.shared ?? false;
  const note =
    sharing === null
      ? " "
      : on
        ? "Can watch it, with each turn you add"
        : sharing.published
          ? "Off: the gallery's version stays public"
          : "Off: only you can open it";
  return (
    <div className="share-access">
      <span className="share-access-icon" aria-hidden>
        {on ? <Globe /> : <Lock />}
      </span>
      <label className="share-access-text" htmlFor={id}>
        <span className="share-access-label">Anyone with the link</span>
        <span className="share-access-note" aria-live="polite">
          {note}
        </span>
      </label>
      <Switch.Root
        id={id}
        className="share-switch"
        checked={on}
        disabled={sharing === null || pending !== null}
        aria-busy={pending !== null}
        onCheckedChange={onChange}
      >
        <Switch.Thumb className="share-switch-thumb" />
      </Switch.Root>
    </div>
  );
}

/**
 * Text to copy, in a field, and Copy. The field may show the text
 * shortened, as a link without its scheme; it holds the text whole
 * whenever it is to be selected: copying, or focused to be copied by
 * hand. Where the frame lets nothing be copied, the field is left
 * selected, whole, and a line beneath it says how to copy it.
 */
function CopyRow({
  label,
  what,
  icon,
  value,
  shown,
  primary,
}: {
  label: string;
  /** What is copied, for the button's name: "Copy the link". */
  what: string;
  icon: ReactNode;
  /** Null while the service has yet to say. */
  value: string | null;
  /** What the field shows while it is not selected, if not the text itself. */
  shown?: string;
  primary?: boolean;
}): ReactNode {
  const field = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState<Copied | null>(null);
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    if (said !== "copied") {
      return undefined;
    }
    const t = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(t);
  }, [said]);
  const copy = () => {
    const f = field.current;
    if (value === null || f === null) {
      return;
    }
    // The text whole in the field now, before copying may select it.
    flushSync(() => setWhole(true));
    void copyText(value, f).then((how) => {
      setSaid(how);
      if (how === "copied") {
        // Nothing left selected behind a copy that went through.
        f.setSelectionRange(0, 0);
        f.blur();
        setWhole(false);
      }
    });
  };
  return (
    <div className="share-row">
      <div className="share-copy">
        <span className="share-copy-label" aria-hidden>
          {icon}
          <span className="share-copy-label-text">{label}</span>
        </span>
        <input
          ref={field}
          className="share-field"
          readOnly
          value={value === null ? "" : whole ? value : (shown ?? value)}
          placeholder={value === null ? "Loading…" : undefined}
          {...(shown === undefined || value === null ? {} : { title: value })}
          aria-label={label}
          spellCheck={false}
          onFocus={(e) => {
            const f = e.currentTarget;
            flushSync(() => setWhole(true));
            selectAll(f);
          }}
          onBlur={() => setWhole(false)}
        />
        <button
          type="button"
          className={primary === true ? "share-button primary" : "share-button"}
          aria-label={`Copy ${what}`}
          disabled={value === null}
          onClick={copy}
        >
          {said === "copied" ? <Check aria-hidden /> : null}
          <span aria-live="polite">
            {said === "copied" ? "Copied" : "Copy"}
          </span>
        </button>
      </div>
      {said === "selected" ? (
        <p className="share-hint" role="status">
          {copyHint({
            touch: matchMedia("(pointer: coarse)").matches,
            mac: /Mac|iPhone|iPad/.test(navigator.platform),
          })}
        </p>
      ) : null}
    </div>
  );
}

/** A refusal's own words, or the sentence for a service that didn't answer. */
function wordsOf(e: unknown): string {
  return e instanceof Refused ? e.message : UNREACHABLE;
}
