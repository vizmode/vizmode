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
 * system's ChipLinks, on Radix's NavigationMenu.
 */

import type { MouseEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { ChipLinks } from "@vizmode/ui/react";
import { Search } from "lucide-react";
import type { CategoryId } from "../contract/categories.ts";
import { CATEGORIES } from "../contract/categories.ts";
import type { GalleryPage } from "../contract/contract.ts";
import StoryCard from "./StoryCard.tsx";

export interface GallerySearchProps {
  readonly page: GalleryPage;
  readonly q: string;
  readonly category: CategoryId | null;
  /** Set when the service did not answer: the page says so. */
  readonly unavailable?: boolean;
}

/** The query string for a search, without empty parts. */
function query(
  q: string,
  category: CategoryId | null,
  cursor?: string,
): string {
  const p = new URLSearchParams();
  if (q.trim() !== "") {
    p.set("q", q.trim());
  }
  if (category !== null) {
    p.set("category", category);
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
  const [page, setPage] = useState(props.page);
  const [more, setMore] = useState<GalleryPage["stories"]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(props.unavailable === true);
  const first = useRef(true);
  const inflight = useRef<AbortController | null>(null);
  /** The cursor after the pages "More stories" has added. */
  const lastNext = useRef<string | null>(null);

  useEffect(() => {
    // The first render is the server's answer already.
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const t = setTimeout(() => {
      inflight.current?.abort();
      const ask = new AbortController();
      inflight.current = ask;
      const search = query(q, category);
      history.replaceState(null, "", `/gallery${search}`);
      setBusy(true);
      fetch(`/gallery.json${search}`, { signal: ask.signal })
        .then((r) => {
          if (!r.ok) {
            throw new Error(String(r.status));
          }
          return r.json() as Promise<GalleryPage>;
        })
        .then((next) => {
          setPage(next);
          setMore([]);
          setFailed(false);
          setBusy(false);
        })
        .catch((error: unknown) => {
          if ((error as Error).name !== "AbortError") {
            setFailed(true);
            setBusy(false);
          }
        });
    }, 200);
    return () => clearTimeout(t);
  }, [q, category]);

  const nextCursor = more.length > 0 ? lastNext.current : page.next;
  const loadMore = (event: MouseEvent) => {
    if (nextCursor === null) {
      return;
    }
    event.preventDefault();
    setBusy(true);
    fetch(`/gallery.json${query(q, category, nextCursor)}`)
      .then((r) => r.json() as Promise<GalleryPage>)
      .then((next) => {
        lastNext.current = next.next;
        setMore((m) => [...m, ...next.stories]);
        setBusy(false);
      })
      .catch(() => {
        setFailed(true);
        setBusy(false);
      });
  };

  const chooseCategory = (c: CategoryId | null) => (event: MouseEvent) => {
    event.preventDefault();
    setCategory(c);
  };
  const shelves = CATEGORIES.filter(
    (c) => (page.counts[c.id] ?? 0) > 0 || c.id === category,
  );
  const all = Object.values(page.counts).reduce((a, b) => a + (b ?? 0), 0);
  const stories = [...page.stories, ...more];

  return (
    <div className="gallery" aria-busy={busy}>
      <form
        className="search"
        role="search"
        action="/gallery"
        method="get"
        onSubmit={(e) => e.preventDefault()}
      >
        <label className="visually-hidden" htmlFor="gallery-q">
          Search the gallery
        </label>
        <Search className="search-icon" aria-hidden />
        <input
          id="gallery-q"
          className="vm-input"
          type="search"
          name="q"
          value={q}
          placeholder="Search the gallery"
          autoComplete="off"
          onChange={(e) => setQ(e.target.value)}
        />
        {category !== null && (
          <input type="hidden" name="category" value={category} />
        )}
      </form>

      <div className="shelves">
        <ChipLinks
          label="Categories"
          items={[
            {
              key: "all",
              href: `/gallery${query(q, null)}`,
              label: "All",
              count: all,
              active: category === null,
              onClick: chooseCategory(null),
            },
            ...shelves.map((c) => ({
              key: c.id,
              href: `/gallery${query(q, c.id)}`,
              label: c.label,
              count: page.counts[c.id] ?? 0,
              active: category === c.id,
              onClick: chooseCategory(c.id),
            })),
          ]}
        />
      </div>

      <p className="found dim small" aria-live="polite">
        {failed
          ? "The gallery did not answer. Try again in a minute."
          : stories.length > 0
            ? countLine(page, q)
            : ""}
      </p>

      {stories.length > 0 ? (
        <ul className="cards">
          {stories.map((s, i) => (
            <StoryCard key={s.id} story={s} eager={i < 4} />
          ))}
        </ul>
      ) : failed ? null : q.trim() !== "" || category !== null ? (
        <div className="empty-state">
          <p>
            No stories match{q.trim() === "" ? " this shelf" : ` “${q.trim()}”`}
            {q.trim() !== "" && category !== null ? " on this shelf" : ""}.
          </p>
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
      ) : (
        <div className="empty-state">
          <p>Nothing is in the gallery yet.</p>
          <p className="small">
            Stories appear here once their authors publish them and they pass
            review.
          </p>
        </div>
      )}

      {nextCursor !== null && stories.length > 0 && (
        <p className="more">
          <a
            className="vm-button"
            href={`/gallery${query(q, category, nextCursor)}`}
            onClick={loadMore}
          >
            More stories
          </a>
        </p>
      )}
    </div>
  );
}
