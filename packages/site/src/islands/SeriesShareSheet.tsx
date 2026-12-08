/**
 * Share, on the owner's own series page: the story Share sheet's shape
 * (ShareSheet.tsx, share-parts.tsx), a popover on a wide screen and a
 * sheet from the bottom on a phone.
 *
 * - First, the link: while the series is private, the one button that
 *   makes it; once shared, the link, Copy link, and Stop sharing, which
 *   asks first as a story's does. A published series' page is public,
 *   so its link is there whether or not it is shared.
 * - Sharing a series shares none of its stories: where some are
 *   private, a line says how many people with the link won't see, with
 *   one explicit action, "Share them too".
 * - Publish to the gallery, one level in: the checklist the gallery
 *   asks of a series (a description, a category, SERIES_SHOWN_FROM
 *   published stories, each unpublished one linked), the category
 *   preset, and Submit, which sends its title and description to
 *   review as a story's are; then where it stands, its changes waiting,
 *   and Unpublish or Withdraw, without asking, as a story's. A series
 *   carries no license: each story keeps its own.
 *
 * A work account's sheet has no Publish row, since work accounts don't
 * publish to the gallery, and says its link reaches people outside the
 * organization.
 *
 * Each change posts to the series' own address (pages/mine/series/
 * [page]), answered as JSON; the service has the last word, and what it
 * refuses comes back in its own sentences, at the top of the sheet.
 */

import { Globe, LayoutGrid, Link2, Lock, Share2 } from "lucide-react";
import { useRef, useState } from "react";
import {
  Checklist,
  ConfirmDialog,
  CopyField,
  List,
  Popsheet,
  Select,
} from "@vizmode/ui/react";
import type { ChecklistItem } from "@vizmode/ui/react";
import type { CategoryId } from "../contract/categories.ts";
import { CATEGORIES, categoryOf } from "../contract/categories.ts";
import type { SeriesOutcome, SeriesView } from "../contract/series.ts";
import {
  UNAVAILABLE,
  postSeries,
  seriesRequirements,
} from "../series-owner.ts";
import { seriesUrl } from "../series-paths.ts";
import { storyPath } from "../story-paths.ts";
import { Row, SystemShareRow, useSystemShare } from "./share-parts.tsx";
import SeriesDetailsDialog from "./SeriesDetailsDialog.tsx";

export interface SeriesShareSheetProps {
  readonly view: SeriesView;
  /** The site's origin, for the link. */
  readonly origin: string;
  /** A work account's series: no Publish, and the link's reach said. */
  readonly work: boolean;
  /** The series as it now stands, after a change made here. */
  readonly onChange: (view: SeriesView) => void;
}

type Action = "share" | "unshare" | "share-stories" | "publish" | "unpublish";
type View = "main" | "publish";

/** The publish row's end: where the series stands in the gallery, in a word or two. */
function publishState(view: SeriesView): string | null {
  const p = view.own?.publication ?? null;
  switch (p?.state) {
    case "published":
      switch (p.change?.state) {
        case "in-review":
          return "Changes in review";
        case "held":
          return "Changes held";
        case "declined":
          return "Changes not accepted";
        case undefined:
          return "Published";
      }
    case "in-review":
      return "In review";
    case "held":
      return "Held";
    case "declined":
      return "Not accepted";
    case undefined:
      return null;
  }
}

export default function SeriesShareSheet(props: SeriesShareSheetProps) {
  const { view } = props;
  const own = view.own;
  const [open, setOpen] = useState(false);
  const [pane, setPane] = useState<View>("main");
  const [busy, setBusy] = useState<Action | null>(null);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [stopping, setStopping] = useState(false);
  const [category, setCategory] = useState<CategoryId | null>(view.category);
  const [was, setWas] = useState(view);
  if (view !== was) {
    setWas(view);
    setCategory(view.category);
  }

  const go = (next: View) => {
    setPane(next);
    setProblems([]);
    setStopping(false);
  };

  const act = (
    action: Action,
    fields: Record<string, string | readonly string[]> = {},
  ) => {
    setBusy(action);
    setProblems([]);
    postSeries<SeriesOutcome>(view.page, { action, ...fields })
      .then((outcome) => {
        if (outcome.ok) {
          props.onChange(outcome.series);
        } else {
          setProblems(outcome.problems);
        }
      })
      .catch(() => setProblems([UNAVAILABLE]))
      .finally(() => {
        setBusy(null);
        setStopping(false);
      });
  };

  const shared = own?.shared === true;
  const published = own?.publication?.state === "published";
  const link = shared || published ? seriesUrl(props.origin, view.page) : null;
  const system = useSystemShare(link);
  const privateStories = view.stories.filter((s) => s.narrower === "private");

  return (
    <Popsheet
      title={pane === "main" ? "Share" : "Publish to the gallery"}
      {...(pane === "main" ? {} : { onBack: () => go("main") })}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          go("main");
        }
      }}
      side="bottom"
      align="start"
      trigger={
        <button type="button" className="vm-button">
          <Share2 aria-hidden />
          Share
        </button>
      }
    >
      <div className="vm-surface-body" data-view={pane}>
        {problems.length > 0 && (
          <div className="vm-note" data-tone="attention" role="alert">
            {problems.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </div>
        )}
        {pane === "main" ? (
          <>
            <section className="share-link" aria-label="Link">
              {link === null ? (
                <div className="share-private">
                  <p className="share-access">
                    <Lock aria-hidden />
                    <span>Only you can see this series.</span>
                  </p>
                  <p className="share-lead">
                    {props.work
                      ? "A link reaches anyone who has it, including people outside your organization. They see the stories in it that are shared too."
                      : "People with its link see the stories in it that are shared too. Sharing the series shares none of them."}
                  </p>
                  <button
                    type="button"
                    className="vm-button"
                    data-variant="primary"
                    disabled={busy !== null}
                    onClick={() => act("share")}
                  >
                    <Link2 aria-hidden />
                    {busy === "share" ? "Making a link…" : "Create link"}
                  </button>
                </div>
              ) : (
                <>
                  <CopyField
                    text={link}
                    shown={link.replace(/^https?:\/\//, "")}
                    name="Link"
                    lines={1}
                    label="Copy link"
                    variant="primary"
                  />
                  <p className="share-access">
                    <Globe aria-hidden />
                    <span>
                      {published
                        ? "It's in the gallery: anyone can find it, with its published stories."
                        : props.work
                          ? "Anyone with the link can watch its shared stories, including people outside your organization."
                          : "Anyone with the link can watch its shared stories."}
                    </span>
                    {shared && !published && (
                      <button
                        type="button"
                        className="vm-text-button"
                        onClick={() => setStopping(true)}
                      >
                        Stop sharing
                      </button>
                    )}
                  </p>
                  <ConfirmDialog
                    open={stopping}
                    onOpenChange={(o) => {
                      if (busy === null) {
                        setStopping(o);
                      }
                    }}
                    title="Stop sharing?"
                    confirm="Stop sharing"
                    destructive
                    busy={busy === "unshare" ? "Stopping…" : null}
                    onConfirm={() => act("unshare")}
                  >
                    <p>
                      The series' link stops working. Its stories stay shared or
                      private as they are now.
                    </p>
                  </ConfirmDialog>
                  {shared && !published && privateStories.length > 0 && (
                    <div className="vm-note series-skips" role="status">
                      <p>
                        {privateStories.length === 1
                          ? "1 of its stories is private, so people with the link won't see it."
                          : `${privateStories.length} of its stories are private, so people with the link won't see them.`}
                      </p>
                      <button
                        type="button"
                        className="vm-button"
                        data-size="sm"
                        disabled={busy !== null}
                        onClick={() =>
                          act("share-stories", {
                            story: privateStories.flatMap((s) =>
                              s.id === undefined ? [] : [s.id],
                            ),
                          })
                        }
                      >
                        {busy === "share-stories"
                          ? "Sharing…"
                          : privateStories.length === 1
                            ? "Share it too"
                            : "Share them too"}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
            {(system || !props.work) && (
              <List label="More ways to share" className="share-rows">
                {system && link !== null && (
                  <SystemShareRow
                    title={view.title}
                    url={link}
                    onShared={() => setOpen(false)}
                  />
                )}
                {!props.work && (
                  <Row
                    icon={<LayoutGrid aria-hidden />}
                    label="Publish to the gallery"
                    end={publishState(view)}
                    onClick={() => go("publish")}
                  />
                )}
              </List>
            )}
          </>
        ) : (
          <Publish
            view={view}
            busy={busy}
            category={category}
            onCategory={setCategory}
            onAct={act}
            onChange={props.onChange}
          />
        )}
      </div>
    </Popsheet>
  );
}

/** The gallery standards, linked where review held or declined a series. */
function StandardsLink() {
  return (
    <a className="vm-link" href="/standards">
      Gallery standards
    </a>
  );
}

function Publish(props: {
  readonly view: SeriesView;
  readonly busy: Action | null;
  readonly category: CategoryId | null;
  readonly onCategory: (c: CategoryId) => void;
  readonly onAct: (
    a: Action,
    fields?: Record<string, string | readonly string[]>,
  ) => void;
  readonly onChange: (view: SeriesView) => void;
}) {
  const { view, busy, category } = props;
  const p = view.own?.publication ?? null;
  const shelf = (id: CategoryId | null) =>
    id === null ? "its category" : (categoryOf(id)?.label ?? id);
  const [editing, setEditing] = useState(false);
  const pane = useRef<HTMLElement>(null);

  if (p !== null && p.state !== "declined") {
    return (
      <section className="share-pane">
        <p className="publish-state">
          <span
            className="vm-badge"
            data-tone={p.state === "published" ? "cue" : undefined}
          >
            {p.state === "published"
              ? "Published"
              : p.state === "held"
                ? "Held for a person"
                : "In review"}
          </span>
          {view.category !== null && <span>in {shelf(view.category)}</span>}
        </p>
        <p className="share-lead">
          {p.state === "published" ? (
            "Anyone can find it in the gallery, with each of its published stories."
          ) : p.state === "held" ? (
            <>
              {p.reason ?? "A person will look at it before it's listed."}{" "}
              <StandardsLink />
            </>
          ) : (
            "Review reads its title and description. It's listed once the review approves them."
          )}
        </p>
        {p.state === "published" && p.change !== null && (
          <div
            className="vm-note"
            data-tone={p.change.state === "declined" ? "attention" : undefined}
            role="status"
          >
            <p>
              <strong>
                {p.change.state === "in-review"
                  ? "Your changes are waiting for review."
                  : p.change.state === "held"
                    ? "Your changes are held for a person."
                    : "Your changes weren't accepted."}
              </strong>{" "}
              {p.change.state !== "in-review" &&
                `${p.change.reason ?? "The review did not say why."} `}
              {p.change.state === "declined"
                ? "The gallery still shows the series as it was approved."
                : "Until they're approved, the gallery shows the series as it was approved."}
            </p>
          </div>
        )}
        <div className="confirm-actions">
          {p.state === "published" && view.category !== null && (
            <a
              className="vm-button"
              data-size="sm"
              data-variant="quiet"
              href={`/gallery?category=${view.category}`}
            >
              Browse {shelf(view.category)}
            </a>
          )}
          <button
            type="button"
            className="vm-button"
            data-size="sm"
            disabled={busy !== null}
            onClick={() => props.onAct("unpublish")}
          >
            {busy === "unpublish"
              ? "Withdrawing…"
              : p.state === "published"
                ? "Unpublish"
                : "Withdraw"}
          </button>
        </div>
      </section>
    );
  }

  const requirements = seriesRequirements(view, category);
  const unpublished = view.stories.filter((s) => s.galleryId === null);
  const items: ChecklistItem[] = requirements.map((r) =>
    r.key === "description"
      ? {
          label: r.label,
          met: r.met,
          action: {
            label: "Add",
            name: "Add a description",
            onSelect: () => setEditing(true),
          },
        }
      : {
          label: r.label,
          met: r.met,
          ...(r.help === undefined ? {} : { help: r.help }),
        },
  );
  const ready = requirements.every((r) => r.met);
  return (
    <section className="share-pane" ref={pane}>
      {p?.state === "declined" && (
        <div className="vm-note" data-tone="attention">
          <p>
            <strong>Not accepted.</strong>{" "}
            {p.reason ?? "The review did not say why."} <StandardsLink />
          </p>
        </div>
      )}
      <p className="share-lead">
        After a short review of its title and description against the{" "}
        <a className="vm-link" href="/standards">
          gallery standards
        </a>
        , anyone can find it in the gallery, with its published stories.
      </p>
      <Checklist label="What the gallery asks" items={items} />
      {!requirements.find((r) => r.key === "published")!.met &&
        unpublished.length > 0 && (
          <ul
            className="publish-unpublished"
            aria-label="Stories not published yet"
          >
            {unpublished.slice(0, 5).map((s) => (
              <li key={s.page}>
                <a className="vm-link" href={storyPath(s.page)}>
                  {s.title}
                </a>
              </li>
            ))}
            {unpublished.length > 5 && (
              <li className="vm-hint">and {unpublished.length - 5} more</li>
            )}
          </ul>
        )}
      <Select
        label="Category"
        layout="inline"
        variant="quiet"
        value={category}
        placeholder="Choose"
        options={CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
        onValueChange={props.onCategory}
      />
      <button
        type="button"
        className="vm-button publish-submit"
        data-variant="primary"
        disabled={busy !== null || !ready}
        onClick={() =>
          props.onAct(
            "publish",
            category !== null && category !== view.category ? { category } : {},
          )
        }
      >
        {busy === "publish"
          ? "Submitting…"
          : p?.state === "declined"
            ? "Submit again"
            : "Submit for review"}
      </button>
      <p className="vm-hint publish-terms">
        Publishing the series publishes none of its stories, and each keeps its
        own license.
      </p>
      <SeriesDetailsDialog
        view={view}
        open={editing}
        focus="description"
        onOpenChange={setEditing}
        onSaved={props.onChange}
        returnFocus={() =>
          pane.current?.querySelector<HTMLElement>(
            ".vm-checklist button, .publish-submit:not(:disabled)",
          ) ?? null
        }
      />
    </section>
  );
}
