/**
 * What the captions button's popover holds (notebooks/costs.md,
 * 2026-12-11), as the player's own popover and the site's page, which
 * shows it as its sheet on a phone, both draw it:
 *
 * - the captions switch, always: it governs the lines that have a
 *   voice, since a line with none always shows its caption;
 * - and, while lines of the story have no narration, the narration
 *   section: how many, why, and the one thing to do (narration.ts).
 *
 * Laid out as rows, so a choice of voice can join the switch later as
 * a row of its own.
 */

import type { ReactNode } from "react";
import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Progress, SwitchRow } from "@vizmode/ui/react";
import type { NarrationState } from "../narration.ts";
import { missingOf, narrationParts } from "../narration.ts";

export interface CaptionsPanelProps {
  /** Whether the person wants captions. */
  readonly captionsOn: boolean;
  /**
   * Why captions show whatever the person chose, when they do: the
   * story has no voice at all, or the player is muted.
   */
  readonly forced: "silent" | "muted" | null;
  readonly narration: NarrationState;
  readonly onCaptions: (on: boolean) => void;
  /** "Narrate this story": settles once the server has taken it. */
  readonly onNarrate: () => Promise<void>;
  /** "Get more minutes", to the Account page's voice minutes. */
  readonly onMinutes: (href: string) => void;
  /** "Open on vizmode.ai", from a sandbox view; rejects with why not. */
  readonly onSite: () => Promise<void>;
}

/** The popover's rows: the captions switch, then narration, if any. */
export function CaptionsPanel(props: CaptionsPanelProps): ReactNode {
  const { narration, forced } = props;
  const parts = narrationParts(narration);
  const missing = missingOf(narration);
  // Why captions show whatever the switch says, where they do: a line
  // with no narration always shows its words, since they are its
  // narration then. Said beneath the switch only where no narration
  // section below says those lines are there, to keep the popover short
  // enough for a reply's view on a phone.
  const hint =
    forced === "muted"
      ? "Always on while muted."
      : parts === null && (forced === "silent" || missing > 0)
        ? "Always on for lines with no narration."
        : undefined;
  return (
    <div className="captions-panel">
      <SwitchRow
        label="Captions"
        checked={forced !== null || props.captionsOn}
        disabled={forced !== null}
        onCheckedChange={props.onCaptions}
        {...(hint === undefined ? {} : { hint })}
      />
      {parts === null ? null : (
        <section className="narration-section" aria-label="Narration">
          <h2 className="narration-state">{parts.state}</h2>
          {parts.reason === null ? null : (
            <p className="narration-reason">{parts.reason}</p>
          )}
          <NarrationActionRow
            parts={parts}
            onNarrate={props.onNarrate}
            onMinutes={props.onMinutes}
            onSite={props.onSite}
          />
        </section>
      )}
    </div>
  );
}

function NarrationActionRow({
  parts,
  onNarrate,
  onMinutes,
  onSite,
}: {
  readonly parts: NonNullable<ReturnType<typeof narrationParts>>;
  readonly onNarrate: () => Promise<void>;
  readonly onMinutes: (href: string) => void;
  readonly onSite: () => Promise<void>;
}): ReactNode {
  // Waiting for the server to take the request: the button says so, and
  // a second press waits with it. The request itself is the server's to
  // keep once taken, so the state that follows is its word.
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const action = parts.action;
  if (action === null) {
    return null;
  }
  const ask = (work: () => Promise<void>) => {
    setAsking(true);
    setProblem(null);
    work().then(
      () => setAsking(false),
      (e: unknown) => {
        setAsking(false);
        setProblem(
          e instanceof Error && e.message !== ""
            ? e.message
            : "That didn’t go through. Try again in a moment.",
        );
      },
    );
  };
  switch (action.kind) {
    case "progress":
      return (
        <div className="narration-progress" role="status">
          <Progress
            fraction={action.total === 0 ? 0 : action.done / action.total}
            decorative
          />
          <span className="vm-hint">{action.text}</span>
        </div>
      );
    case "narrate":
      return (
        <div className="narration-action">
          <button
            type="button"
            className="vm-button"
            data-variant="primary"
            data-size="sm"
            aria-busy={asking}
            disabled={asking}
            onClick={() => ask(onNarrate)}
          >
            Narrate this story
          </button>
          {action.cost === null ? null : (
            <span className="vm-hint">{action.cost}</span>
          )}
          {problem === null ? null : (
            <p className="vm-hint" data-tone="attention" role="alert">
              {problem}
            </p>
          )}
        </div>
      );
    case "minutes":
      return (
        <div className="narration-action">
          <a
            className="vm-button"
            data-variant="primary"
            data-size="sm"
            href={action.href}
            target="_blank"
            rel="noopener"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onMinutes(action.href);
            }}
          >
            Get more minutes
          </a>
          <span className="vm-hint">{action.cost}</span>
        </div>
      );
    case "site":
      return (
        <div className="narration-action">
          <button
            type="button"
            className="vm-button"
            data-size="sm"
            aria-busy={asking}
            disabled={asking}
            onClick={() => ask(onSite)}
          >
            {asking ? "Opening…" : `Narrate on ${action.site}`}
            <ExternalLink aria-hidden />
          </button>
          {problem === null ? null : (
            <p className="vm-hint" data-tone="attention" role="alert">
              {problem}
            </p>
          )}
        </div>
      );
  }
}
