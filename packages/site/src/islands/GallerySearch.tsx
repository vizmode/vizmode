/**
 * The gallery's search, shelves and results, as one island hydrated on
 * load (client:load): searching is what the page is for, so it should
 * answer as a person types. The server renders the first page of
 * results into it, and without script the form and the shelf links work
 * as plain GETs of /gallery.
 *
 * As a person types, it asks /gallery.json for the same query the URL
 * would carry, and keeps the URL in step, so a search can be shared and
 * the back button leaves the gallery rather than undoing keystrokes.
 *
 * The shelves are links, so they work without script too: the design
 * system's ChipLinks, on Radix's NavigationMenu. So is the order beside
 * the count (Popular, Top, Newest; ranking.ts), segmented, since it
 * orders the one list the shelves filter. A search ranks the best
 * matches first, and the order chosen ranks those that match alike.
 */

import type { MouseEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { ChipLinks, TextField } from "@vizmode/ui/react";
import { Search } from "lucide-react";
import type { CategoryId } from "../contract/categories.ts";
import { CATEGORIES } from "../contract/categories.ts";
import type { GalleryPage } from "../contract/contract.ts";
import type { GallerySort } from "../contract/ranking.ts";
import { DEFAULT_SORT } from "../contract/ranking.ts";
import PosterImage from "../components/PosterImage.tsx";
import { FRAMES } from "../showcase.ts";
import StoryCard from "./StoryCard.tsx";

export interface GallerySearchProps {
  readonly page: GalleryPage;
  readonly q: string;
  readonly category: CategoryId | null;
  /** The order the page shows. */
  readonly sort: GallerySort;
  /** Set when the service did not answer: the page says so. */
  readonly unavailable?: boolean;
  /** Whether people can publish yet (stories.ts); an empty gallery says when not. */
  readonly publishing: boolean;
  /**
   * Whether `page` is a later page, asked for by its cursor: what the
   * "More stories" link opens where no script runs.
   */
  readonly later?: boolean;
}

/** The orders, as the gallery offers them. */
const SORTS: readonly { readonly sort: GallerySort; readonly label: string }[] =
  [
    { sort: "popular", label: "Popular" },
    { sort: "top", label: "Top" },
    { sort: "newest", label: "Newest" },
  ];

/** The query string for a search, without empty or default parts. */
function query(
  q: string,
  category: CategoryId | null,
  sort: GallerySort,
  cursor?: string,
): string {
  const p = new URLSearchParams();
  if (q.trim() !== "") {
    p.set("q", q.trim());
  }
  if (category !== null) {
    p.set("category", category);
  }
  if (sort !== DEFAULT_SORT) {
    p.set("sort", sort);
  }
  if (cursor !== undefined) {
    p.set("cursor", cursor);
  }
  const s = p.toString();
  return s === "" ? "" : `?${s}`;
}

function countLine(page: GalleryPage, q: string): string {
  const n = page.total;
  const stories = `${n} ${n === 1 ? "story" : "stories"}`;
  return q.trim() === ""
    ? stories
    : `${stories} ${n === 1 ? "matches" : "match"}`;
}

export default function GallerySearch(props: GallerySearchProps) {
  const [q, setQ] = useState(props.q);
  const [category, setCategory] = useState<CategoryId | null>(props.category);
  const [sort, setSort] = useState<GallerySort>(props.sort);
  const [page, setPage] = useState(props.page);
  /** The pages "More stories" has added, and the cursor after them. */
  const [more, setMore] = useState<{
    readonly stories: GalleryPage["stories"];
    readonly next: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(props.unavailable === true);
  const first = useRef(true);
  /** The one request under way, a search or more of one. */
  const inflight = useRef<AbortController | null>(null);
  const cards = useRef<HTMLUListElement | null>(null);
  /** The first card a "More stories" added, to take the focus. */
  const focusAt = useRef<number | null>(null);

  /** Asks for a page; a newer request cancels an older one. */
  const ask = async (search: string): Promise<GalleryPage> => {
    inflight.current?.abort();
    const controller = new AbortController();
    inflight.current = controller;
    setBusy(true);
    const r = await fetch(`/gallery.json${search}`, {
      signal: controller.signal,
    });
    if (!r.ok) {
      throw new Error(String(r.status));
    }
    return (await r.json()) as GalleryPage;
  };
  const failure = (error: unknown) => {
    if ((error as Error).name !== "AbortError") {
      setFailed(true);
      setBusy(false);
    }
  };

  useEffect(() => {
    // The first render is the server's answer already.
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const t = setTimeout(() => {
      const search = query(q, category, sort);
      history.replaceState(null, "", `/gallery${search}`);
      ask(search)
        .then((next) => {
          setPage(next);
          setMore(null);
          setFailed(false);
          setBusy(false);
        })
        .catch(failure);
    }, 200);
    return () => clearTimeout(t);
  }, [q, category, sort]);

  // Keyboard and screen reader users land on the first story added.
  useEffect(() => {
    const at = focusAt.current;
    if (at !== null) {
      focusAt.current = null;
      cards.current
        ?.querySelector<HTMLAnchorElement>(`li:nth-child(${at + 1}) a`)
        ?.focus();
    }
  }, [more]);

  const nextCursor = more === null ? page.next : more.next;
  const loadMore = (event: MouseEvent) => {
    if (nextCursor === null) {
      return;
    }
    event.preventDefault();
    if (busy) {
      return;
    }
    const shown = page.stories.length + (more?.stories.length ?? 0);
    ask(query(q, category, sort, nextCursor))
      .then((next) => {
        focusAt.current = shown;
        // A page from a newer ranking than the first (its snapshot was
        // gone) may hold a story shown already: it is shown once.
        const seen = new Set([
          ...page.stories.map((s) => s.id),
          ...(more?.stories ?? []).map((s) => s.id),
        ]);
        setMore((m) => ({
          stories: [
            ...(m?.stories ?? []),
            ...next.stories.filter((s) => !seen.has(s.id)),
          ],
          next: next.next,
        }));
        setBusy(false);
      })
      .catch(failure);
  };

  const chooseCategory = (c: CategoryId | null) => (event: MouseEvent) => {
    event.preventDefault();
    setCategory(c);
  };
  const chooseSort = (s: GallerySort) => (event: MouseEvent) => {
    event.preventDefault();
    setSort(s);
  };
  const shelves = CATEGORIES.filter(
    (c) => (page.counts[c.id] ?? 0) > 0 || c.id === category,
  );
  const all = Object.values(page.counts).reduce((a, b) => a + (b ?? 0), 0);
  const stories = [...page.stories, ...(more?.stories ?? [])];

  // Nothing published at all: no search or shelves to offer, only what
  // the gallery will hold and how to make the first of it.
  if (!failed && all === 0 && q.trim() === "" && category === null) {
    return <Opening publishing={props.publishing} />;
  }

  return (
    <div className="gallery" aria-busy={busy}>
      <form
        className="search"
        role="search"
        action="/gallery"
        method="get"
        onSubmit={(e) => e.preventDefault()}
      >
        <TextField
          id="gallery-q"
          label="Search the gallery"
          labelHidden
          size="lg"
          type="search"
          name="q"
          icon={<Search />}
          value={q}
          placeholder="Search the gallery"
          autoComplete="off"
          onValueChange={setQ}
        />
        {category !== null && (
          <input type="hidden" name="category" value={category} />
        )}
        {sort !== DEFAULT_SORT && (
          <input type="hidden" name="sort" value={sort} />
        )}
      </form>

      <div className="shelves">
        <ChipLinks
          label="Categories"
          items={[
            {
              key: "all",
              href: `/gallery${query(q, null, sort)}`,
              label: "All",
              count: all,
              active: category === null,
              onClick: chooseCategory(null),
            },
            ...shelves.map((c) => ({
              key: c.id,
              href: `/gallery${query(q, c.id, sort)}`,
              label: c.label,
              count: page.counts[c.id] ?? 0,
              active: category === c.id,
              onClick: chooseCategory(c.id),
            })),
          ]}
        />
      </div>

      <div className="found">
        <p className="dim small" aria-live="polite">
          {failed
            ? "The gallery did not answer. Try again in a minute."
            : stories.length > 0
              ? countLine(page, q)
              : ""}
          {!failed && props.later === true && more === null && (
            <>
              {" · "}
              <a
                className="vm-link"
                href={`/gallery${query(q, category, sort)}`}
              >
                Back to the first stories
              </a>
            </>
          )}
        </p>
        <ChipLinks
          label="Order"
          variant="segmented"
          items={SORTS.map((o) => ({
            key: o.sort,
            href: `/gallery${query(q, category, o.sort)}`,
            label: o.label,
            active: sort === o.sort,
            onClick: chooseSort(o.sort),
          }))}
        />
      </div>

      {stories.length > 0 ? (
        <ul className="cards" ref={cards}>
          {stories.map((s, i) => (
            <StoryCard key={s.id} story={s} eager={i < 4} />
          ))}
        </ul>
      ) : failed ? null : q.trim() !== "" || category !== null ? (
        <div className="empty-state">
          <h2>
            No stories match{q.trim() === "" ? " this shelf" : ` “${q.trim()}”`}
            {q.trim() !== "" && category !== null ? " on this shelf" : ""}
          </h2>
          <p>Try fewer words, or another shelf.</p>
          <a
            className="vm-link"
            href="/gallery"
            onClick={(e) => {
              e.preventDefault();
              setQ("");
              setCategory(null);
            }}
          >
            Show every story
          </a>
        </div>
      ) : null}

      {nextCursor !== null && stories.length > 0 && (
        <div className="more">
          <a
            className="vm-button"
            href={`/gallery${query(q, category, sort, nextCursor)}`}
            onClick={loadMore}
            aria-disabled={busy}
          >
            More stories
          </a>
          {props.later !== true && (
            <p className="dim small">
              Showing {stories.length} of {page.total}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The gallery before anything is in it: a surface holding a fan of
 * frames from real stories, what the gallery will be, and the way to
 * make a story. Said as it is: publishing is coming, or nothing is
 * published yet.
 */
function Opening({ publishing }: { readonly publishing: boolean }) {
  const fan = [FRAMES[4], FRAMES[1], FRAMES[0]].filter((f) => f !== undefined);
  return (
    <section className="opening" aria-labelledby="opening-title">
      <div className="opening-fan" aria-hidden="true">
        {fan.map((f) => (
          <div key={f.src} className="poster">
            <PosterImage src={f.src} width={480} height={270} eager />
          </div>
        ))}
      </div>
      <div className="opening-words">
        {!publishing && <span className="vm-badge">Coming soon</span>}
        <h2 id="opening-title" className="h3">
          {publishing ? "Nothing is published yet" : "The gallery opens soon"}
        </h2>
        <p className="dim">
          {publishing
            ? "Stories appear here once their authors publish them and a review approves them."
            : "Soon you can publish the stories your assistant makes, and after a short review anyone can find them here."}
        </p>
        <p className="opening-actions">
          <a className="vm-button" data-variant="primary" href="/mcp">
            Add to AI
          </a>
          <a className="vm-link" href="/">
            See one play
          </a>
        </p>
      </div>
    </section>
  );
}
