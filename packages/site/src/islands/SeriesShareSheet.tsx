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
 * - Publish to the gallery, one level in, which publishes the series
 *   and its stories in one go: the checklist the gallery asks of a
 *   series (a description, a category, SERIES_SHOWN_FROM stories), the
 *   category preset, what happens to each story (those going to review,
 *   any taking the nearest license its original allows or the series'
 *   shelf, any left out until it has a title or a description, with
 *   Add, any that can't be published or weren't accepted, and those
 *   already published or in review, left as they are), one license and
 *   credit for all of them, the pictures, and Submit. Then where it
 *   stands, its changes waiting, stories still to send, and Unpublish
 *   or Withdraw, which asks whether its stories go too, checked.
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
import { useEffect, useRef, useState } from "react";
import {
  CheckRow,
  Checklist,
  ConfirmDialog,
  CopyField,
  List,
  Popsheet,
  Select,
  TextField,
} from "@vizmode/ui/react";
import type { ChecklistItem } from "@vizmode/ui/react";
import type { CategoryId } from "../contract/categories.ts";
import { CATEGORIES, categoryOf } from "../contract/categories.ts";
import { SERIES_SHOWN_FROM } from "../contract/contract.ts";
import type { LicenseId } from "../contract/licenses.ts";
import {
  CREDIT_LIMIT,
  DEFAULT_LICENSE,
  LICENSE_IDS,
  creditOf,
  licenseOf,
} from "../contract/licenses.ts";
import type {
  PublishingStory,
  SeriesOutcome,
  SeriesPublishing,
  SeriesView,
} from "../contract/series.ts";
import { LICENSE_OPTIONS, LICENSE_WORDS, licenseName } from "../license.ts";
import type { PublishPlan, PublishingOutcome } from "../series-owner.ts";
import {
  UNAVAILABLE,
  keptWords,
  nearestWords,
  needsWords,
  postSeries,
  publishPlan,
  sendingWords,
  seriesRequirements,
  storyName,
  unpublishCount,
} from "../series-owner.ts";
import { seriesUrl } from "../series-paths.ts";
import { storyPath } from "../story-paths.ts";
import DetailsDialog from "./DetailsDialog.tsx";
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
  // A story's own details, opened from the stories left out for want of them.
  const [details, setDetails] = useState<PublishingStory | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pane = useRef<HTMLElement>(null);
  // What publishing would do to each story, asked as the pane opens and
  // again after every change here.
  const [publishing, setPublishing] = useState<SeriesPublishing | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);
  const [license, setLicense] = useState<LicenseId>(DEFAULT_LICENSE);
  const [credit, setCredit] = useState<string | null>(null);
  const [pictures, setPictures] = useState(false);
  // In a series already submitted: its stories still to send, as a form.
  const [sending, setSending] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [withStories, setWithStories] = useState(true);
  const [answered, setAnswered] = useState(view);
  if (answered !== view) {
    // What it would do is asked again: the answer before is out of date.
    setAnswered(view);
    setPublishing(null);
    setSending(false);
    setUnpublishing(false);
  }
  useEffect(() => {
    let live = true;
    fetch(`/mine/series/${encodeURIComponent(view.page)}?publishing`, {
      headers: { accept: "application/json" },
    })
      .then((r) => r.json() as Promise<PublishingOutcome>)
      .then((o) => {
        if (!live) {
          return;
        }
        if (o.ok) {
          setPublishing(o.publishing);
          setFailed(false);
          setCredit((c) => c ?? o.publishing.credit ?? "");
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (live) {
          setFailed(true);
        }
      });
    return () => {
      live = false;
    };
  }, [view, asked]);

  const plan = publishing === null ? null : publishPlan(publishing, license);
  const headed = p !== null && p.state !== "declined";
  const unsent = plan === null ? 0 : plan.sending.length + plan.needs.length;

  if (p !== null && headed && !sending) {
    const out = unpublishCount(view);
    const waiting = view.stories.filter((s) => s.narrower === "waiting").length;
    const asks = out > 0 || waiting > 0;
    const verb = p.state === "published" ? "Unpublish" : "Withdraw";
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
            `Anyone can find it in the gallery once ${SERIES_SHOWN_FROM} of its stories are approved, with each of its published stories.`
          ) : p.state === "held" ? (
            <>
              {p.reason ?? "A person will look at it before it's listed."}{" "}
              <StandardsLink />
            </>
          ) : (
            `Review reads its title and description, and each of its stories as itself. It's listed once those and ${SERIES_SHOWN_FROM} of its stories are approved.`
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
        {unsent > 0 && (
          <div className="vm-note series-unsent" role="status">
            <p>
              {unsent === 1
                ? "1 of its stories isn't in review yet."
                : `${unsent} of its stories aren't in review yet.`}
            </p>
            <button
              type="button"
              className="vm-button"
              data-size="sm"
              disabled={busy !== null}
              onClick={() => setSending(true)}
            >
              {unsent === 1 ? "Publish it" : "Publish them"}
            </button>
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
            onClick={() => {
              if (asks) {
                setWithStories(true);
                setUnpublishing(true);
              } else {
                props.onAct("unpublish");
              }
            }}
          >
            {busy === "unpublish" ? "Withdrawing…" : verb}
          </button>
        </div>
        <ConfirmDialog
          open={unpublishing}
          onOpenChange={(o) => {
            if (busy === null) {
              setUnpublishing(o);
            }
          }}
          title={
            p.state === "published"
              ? "Unpublish the series?"
              : "Withdraw the series?"
          }
          confirm={verb}
          busy={busy === "unpublish" ? "Withdrawing…" : null}
          onConfirm={() =>
            props.onAct(
              "unpublish",
              out > 0 && withStories ? { stories: "yes" } : {},
            )
          }
        >
          <p>
            {p.state === "published"
              ? "The series leaves the gallery."
              : "The series' review is withdrawn."}
          </p>
          {out > 0 && (
            <CheckRow checked={withStories} onCheckedChange={setWithStories}>
              Also take its {out === 1 ? "story" : `${out} stories`} out of the
              gallery
            </CheckRow>
          )}
          {out > 0 && (
            <p className="vm-hint">
              {withStories
                ? "Any still in review are withdrawn too."
                : "Each stays in the gallery on its own page, as it is now."}
            </p>
          )}
          {waiting > 0 && (
            <p className="vm-hint">
              {waiting === 1
                ? "The story waiting for review won't be sent."
                : `The ${waiting} stories waiting for review won't be sent.`}
            </p>
          )}
        </ConfirmDialog>
      </section>
    );
  }

  const requirements = seriesRequirements(view, category);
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
  const goes = plan?.sending.length ?? 0;
  const needsPictures = (plan?.pictures.length ?? 0) > 0;
  const submittable =
    busy === null &&
    plan !== null &&
    (headed ? goes > 0 : ready) &&
    (goes === 0 ||
      (creditOf(credit ?? "") !== null && (!needsPictures || pictures)));
  const addDetails = (s: PublishingStory) => {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setDetails(s);
  };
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
      {headed ? (
        <p className="share-lead">
          These go to review, each as itself, and join the series in the gallery
          as each is approved.
        </p>
      ) : (
        <>
          <p className="share-lead">
            After a short review against the{" "}
            <a className="vm-link" href="/standards">
              gallery standards
            </a>
            , anyone can find the series in the gallery, with its stories. It
            shows there once its title and description and {SERIES_SHOWN_FROM}{" "}
            of its stories are approved; the rest join as each passes.
          </p>
          <Checklist label="What the gallery asks" items={items} />
          <Select
            label="Category"
            layout="inline"
            variant="quiet"
            value={category}
            placeholder="Choose"
            options={CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
            onValueChange={props.onCategory}
          />
        </>
      )}
      <Stories
        plan={plan}
        failed={failed}
        shelf={category === null ? null : shelf(category)}
        onAdd={addDetails}
      />
      {goes > 0 && (
        <>
          <div className="publish-license">
            <Select
              label="License"
              layout="inline"
              variant="quiet"
              value={license}
              options={LICENSE_IDS.map((id) => ({
                value: id,
                label: LICENSE_OPTIONS[id],
              }))}
              onValueChange={setLicense}
            />
            <p className="vm-hint">
              {LICENSE_WORDS[license]}{" "}
              <a
                className="vm-link"
                href={licenseOf(license)?.deed}
                target="_blank"
                rel="noopener"
              >
                About {licenseName(license)}
              </a>
            </p>
            {plan!.sending
              .filter((s) => s.nearest)
              .map((s) => (
                <p key={s.story.id} className="vm-hint">
                  {nearestWords(s)}
                </p>
              ))}
          </div>
          <TextField
            label="Credit as"
            value={credit ?? ""}
            onValueChange={setCredit}
            maxLength={CREDIT_LIMIT}
            autoComplete="off"
            placeholder="A pen name, or your own"
            hint="Shown with each story and on every copy. Any name you like."
          />
          {needsPictures && (
            <div className="publish-pictures">
              <CheckRow checked={pictures} onCheckedChange={setPictures}>
                I have the right to publish the pictures from outside VizMode
                that{" "}
                {plan!.pictures.length === 1
                  ? "one of these stories shows"
                  : `${plan!.pictures.length} of these stories show`}
                .
              </CheckRow>
              <ul
                className="publish-picture-list"
                aria-label="Stories with pictures from outside VizMode"
              >
                {plan!.pictures.map((s) => (
                  <li key={s.id}>
                    <span>{storyName(s)}</span>
                    <span className="vm-hint">
                      {s.pictures.length === 1
                        ? "1 picture"
                        : `${s.pictures.length} pictures`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <button
        type="button"
        className="vm-button publish-submit"
        data-variant="primary"
        disabled={!submittable}
        onClick={() =>
          props.onAct("publish", {
            license,
            credit: credit ?? "",
            ...(needsPictures && pictures ? { pictures: "yes" } : {}),
            ...(!headed && category !== null && category !== view.category
              ? { category }
              : {}),
          })
        }
      >
        {busy === "publish"
          ? "Submitting…"
          : headed
            ? goes === 1
              ? "Submit 1 story"
              : `Submit ${goes} stories`
            : p?.state === "declined"
              ? "Submit again"
              : "Submit for review"}
      </button>
      {headed && (
        <button
          type="button"
          className="vm-button publish-submit"
          data-variant="quiet"
          disabled={busy !== null}
          onClick={() => setSending(false)}
        >
          Cancel
        </button>
      )}
      {goes > 0 && (
        <p className="vm-hint publish-terms">
          {licenseOf(license)?.attribution === false
            ? "Once they're published, anyone may use them as CC0 allows, for good"
            : `Once they're published, anyone may use them as ${licenseName(license)} allows, for good`}
          : unpublishing takes them out of the gallery, not out of copies made
          meanwhile.{" "}
          <a className="vm-link" href="/terms#publishing">
            Terms
          </a>
        </p>
      )}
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
      {details !== null && (
        <DetailsDialog
          story={details}
          open
          focus={details.needs[0] ?? "description"}
          onOpenChange={(o) => {
            if (!o) {
              setDetails(null);
            }
          }}
          onSaved={() => setAsked((n) => n + 1)}
          returnFocus={() =>
            (opener.current?.isConnected === true ? opener.current : null) ??
            pane.current?.querySelector<HTMLElement>(
              ".publish-story-list button, .publish-submit:not(:disabled)",
            ) ??
            null
          }
        />
      )}
    </section>
  );
}

/**
 * What publishing the series does to each of its stories: those going
 * to review, those left out and why, with Add where a title or a
 * description is all that's missing, and those left as they are.
 */
function Stories(props: {
  readonly plan: PublishPlan | null;
  readonly failed: boolean;
  /** The series' shelf, which a story with none takes. */
  readonly shelf: string | null;
  readonly onAdd: (s: PublishingStory) => void;
}) {
  const { plan } = props;
  if (plan === null) {
    return (
      <p className="share-lead" role="status">
        {props.failed
          ? "Its stories could not be read just now. Try again in a minute."
          : "Reading its stories…"}
      </p>
    );
  }
  const shelfless = plan.sending.filter((s) => s.shelf).length;
  const kept = keptWords(plan);
  return (
    <section className="publish-stories" aria-label="Its stories">
      <p className="share-lead">
        {sendingWords(plan)}
        {plan.sending.length > 0 &&
          " Each keeps its own title, description and category."}
      </p>
      {shelfless > 0 && (
        <p className="vm-hint">
          {shelfless === 1
            ? "1 has no category of its own"
            : `${shelfless} have no category of their own`}
          : {shelfless === 1 ? "it goes" : "they go"} on{" "}
          {props.shelf ?? "the series' category"}.
        </p>
      )}
      {plan.needs.length > 0 && (
        <div className="vm-note">
          <p>
            <strong>
              Left out until {plan.needs.length === 1 ? "it has" : "each has"}{" "}
              {needsWords(plan.needs)}.
            </strong>{" "}
            Add {plan.needs.length === 1 ? "it" : "them"}, and{" "}
            {plan.needs.length === 1 ? "it goes" : "they go"} with the rest.
          </p>
          <ul className="publish-story-list" aria-label="Stories to finish">
            {plan.needs.map((s) => (
              <li key={s.id}>
                <span>{storyName(s)}</span>
                <button
                  type="button"
                  className="vm-button"
                  data-size="sm"
                  aria-label={`Add ${needsWords([s])} to “${storyName(s)}”`}
                  onClick={() => props.onAdd(s)}
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {plan.blocked.length > 0 && (
        <div className="vm-note">
          <p>
            <strong>
              {plan.blocked.length === 1
                ? "1 can't be published:"
                : `${plan.blocked.length} can't be published:`}
            </strong>
          </p>
          <ul className="publish-story-list" aria-label="Stories left out">
            {plan.blocked.map((s) => (
              <li key={s.id} data-why="">
                <a className="vm-link" href={storyPath(s.page)}>
                  {storyName(s)}
                </a>
                <span className="vm-hint">{s.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {plan.declined.length > 0 && (
        <div className="vm-note" data-tone="attention">
          <p>
            <strong>
              {plan.declined.length === 1
                ? "1 wasn't accepted, and stays out:"
                : `${plan.declined.length} weren't accepted, and stay out:`}
            </strong>
          </p>
          <ul className="publish-story-list" aria-label="Stories not accepted">
            {plan.declined.map((s) => (
              <li key={s.id} data-why="">
                <a className="vm-link" href={storyPath(s.page)}>
                  {storyName(s)}
                </a>
                <span className="vm-hint">
                  {s.reason ?? "The review did not say why."}
                </span>
              </li>
            ))}
          </ul>
          <p className="vm-hint">
            Change one, then submit it again from its own page.
          </p>
        </div>
      )}
      {kept !== null && <p className="vm-hint">{kept}</p>}
    </section>
  );
}
