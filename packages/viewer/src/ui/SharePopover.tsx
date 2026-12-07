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
 * Built from the design system's Popover, CopyField and SwitchRow
 * (@vizmode/ui), in the player's tokens.
 *
 * What stands is the service's to say (share.ts): the popover asks each
 * time it opens, shows the switch's new position while the service
 * answers, and puts it back with the service's own words if it refuses.
 * Copying goes as far as the host's frame allows (the CopyField's
 * copy.ts), and where nothing may be copied, leaves the text selected
 * and says how.
 */

import { Code2, ExternalLink, Globe, Link2, Lock, Share2 } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { CopyField, IconButton, Popover, SwitchRow } from "@vizmode/ui/react";
import type { Sharing } from "../share.ts";
import { Refused } from "../share.ts";
import type { UiActions } from "./store.ts";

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
  const on = pending ?? sharing?.shared ?? false;

  return (
    <Popover
      label="Share"
      className="share"
      outsidePress="closes"
      side="top"
      align="end"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setProblem(null);
        }
      }}
      // The link's Copy is what most come for, and the focus starts there:
      // a field to copy from is not in the tab order (CopyField).
      trigger={
        <IconButton label="Share" tipSide="top" disabled={disabled}>
          <Share2 />
        </IconButton>
      }
    >
      <div className="vm-surface-body">
        {standing.kind === "failed" ? (
          <div className="vm-note" data-tone="attention" role="alert">
            <p>{standing.message}</p>
            <button
              type="button"
              className="vm-button"
              data-size="sm"
              onClick={() => setAsked((n) => n + 1)}
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            <CopyField
              name="Link"
              icon={<Link2 aria-hidden />}
              what="the link"
              lines={1}
              text={sharing?.url ?? null}
              {...(sharing === null
                ? {}
                : { shown: sharing.url.replace(/^https?:\/\//, "") })}
              variant="primary"
            />
            <SwitchRow
              icon={on ? <Globe /> : <Lock />}
              label="Anyone with the link"
              hint={
                sharing === null
                  ? " "
                  : on
                    ? "Can watch it, with each turn you add"
                    : sharing.published
                      ? "Off: the gallery's version stays public"
                      : "Off: only you can open it"
              }
              checked={on}
              disabled={sharing === null || pending !== null}
              busy={pending !== null}
              onCheckedChange={setShared}
            />
            {problem === null ? null : (
              <p
                className="vm-hint share-problem"
                data-tone="attention"
                role="alert"
              >
                {problem}
              </p>
            )}
            {!embeddable ? null : (
              <CopyField
                name="Embed"
                icon={<Code2 aria-hidden />}
                what="the embed code"
                lines={1}
                text={embed}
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
      </div>
    </Popover>
  );
}

/** A refusal's own words, or the sentence for a service that didn't answer. */
function wordsOf(e: unknown): string {
  return e instanceof Refused ? e.message : UNREACHABLE;
}
