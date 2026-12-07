/**
 * The fixtures' stories: which sessions they come from, and what only
 * a person could say of them (the category an author would choose, and
 * where each stands in the fixture person's own list). What the
 * sessions themselves say (title, narration, length) is read by
 * scripts/fixtures.ts into stories.json.
 *
 * Only these seven: six whose frames are already public, in the README
 * and the brand's mocks, and the owl pellet, which the user asked for
 * in the gallery. Other stories on the computer stay out, some of them
 * deliberately (brand/README.md's rule for public material).
 */

import type { CategoryId } from "../contract/categories.ts";
import type {
  Audience,
  MadeFrom,
  Picture,
  PublicationChange,
  PublicationState,
  Source,
} from "../contract/contract.ts";
import type { StoryLicense } from "../contract/licenses.ts";
import type { Tally } from "../contract/ranking.ts";

/** Where a fixture stands in the fixture person's own list. */
export interface FixtureState {
  /** The share link's id, if it is shared. */
  readonly shareId?: string;
  readonly publication?: {
    readonly state: PublicationState;
    readonly reason?: string;
    /** Its license; CC BY 4.0 credited to VizMode, as the curated stories are, unless said. */
    readonly license?: StoryLicense;
    /** A change waiting on it while it is published; none unless said. */
    readonly change?: PublicationChange;
  };
  /**
   * The story it was made from, as a copy credits it, and so the
   * licenses it may take: a stand-in, since no fixture is really a copy.
   */
  readonly madeFrom?: MadeFrom;
  /** Pictures from outside VizMode it shows, as its owner sees them: stand-ins. */
  readonly pictures?: readonly Picture[];
}

export interface FixtureStory {
  /** Its local session's name, under ~/.vizmode/sessions. */
  readonly session: string;
  /** Its gallery id and the name of its files. */
  readonly slug: string;
  readonly category: CategoryId;
  /** Said where the session predates `story.audience`. */
  readonly audience?: Audience;
  /** Its poster, under public/stories/. */
  readonly poster: string;
  /** Whether scripts/fixtures.ts draws the poster; otherwise it is the README's frame. */
  readonly renderPoster?: boolean;
  /**
   * The beat whose end the README's frame shows, where that is not the
   * story's poster, so its light picture shows the same moment.
   */
  readonly frameBeat?: string;
  readonly createdAt: string;
  readonly publishedAt: string;
  /** How the fixture person's list shows it. */
  readonly mine: FixtureState;
  /**
   * Votes and views as if people had watched it: stand-ins, so that
   * Popular, Top and Newest order the gallery differently in `pnpm dev`.
   */
  readonly reception?: Tally;
}

/** What scripts/fixtures.ts reads from a session (stories.json). */
export interface FixtureRecord {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly audience: Audience;
  readonly sources: readonly Source[];
  readonly narration: readonly string[];
  readonly beats: number;
  readonly durationSeconds: number;
  readonly voiced: boolean;
}

/**
 * The fixture person made all seven. Six are in the gallery, two of
 * them shared by link too; the eggs are shared and waiting for review,
 * so the gallery holds six. An eighth, an untitled story with no
 * voice, private, is made in service.ts. Sharing and publishing in
 * `pnpm dev` change these in memory, until the server restarts.
 */
export const FIXTURE_STORIES: readonly FixtureStory[] = [
  {
    session: "20261205-180131-6152",
    slug: "anatomy-of-a-cell",
    reception: { up: 14, down: 1, views: 412 },
    category: "science",
    poster: "cell.png",
    createdAt: "2026-12-05T18:01:31Z",
    publishedAt: "2026-12-05T18:40:00Z",
    mine: {
      shareId: "Qd3vK8mTz1",
      publication: { state: "published" },
    },
  },
  {
    session: "20261205-183157-d62d",
    slug: "how-a-sewing-machine-works",
    reception: { up: 6, down: 0, views: 138 },
    category: "how-things-work",
    poster: "sewing-machine.png",
    frameBeat: "b3",
    createdAt: "2026-12-05T18:31:57Z",
    publishedAt: "2026-12-05T19:05:00Z",
    mine: { publication: { state: "published" } },
  },
  {
    session: "20261205-193755-69db",
    slug: "how-the-6502-works",
    reception: { up: 22, down: 2, views: 1240 },
    category: "computing",
    poster: "6502.png",
    frameBeat: "b4",
    createdAt: "2026-12-05T19:37:55Z",
    publishedAt: "2026-12-05T20:10:00Z",
    mine: { shareId: "Lp7wX2cR9e", publication: { state: "published" } },
  },
  {
    session: "20261205-195855-bd62",
    slug: "how-games-make-a-sword-slash",
    reception: { up: 3, down: 1, views: 87 },
    category: "computing",
    audience: "child",
    poster: "bloom.png",
    frameBeat: "b5",
    createdAt: "2026-12-05T19:58:55Z",
    publishedAt: "2026-12-05T20:30:00Z",
    mine: { publication: { state: "published" } },
  },
  {
    session: "20261205-191729-2de4",
    slug: "soft-scrambled-eggs",
    reception: { up: 0, down: 0, views: 9 },
    category: "food-home-and-craft",
    poster: "scrambled-eggs.png",
    frameBeat: "b5",
    createdAt: "2026-12-05T19:17:29Z",
    publishedAt: "2026-12-05T19:50:00Z",
    mine: {
      shareId: "Hs4nB6yJ0a",
      publication: { state: "in-review" },
      pictures: [
        { name: "pan", from: "https://example.org/photos/nonstick-pan.jpg" },
        { name: "whisk", from: "whisk.jpg" },
      ],
    },
  },
  {
    session: "20261205-202501-04ae",
    slug: "paper-crane",
    reception: { up: 1, down: 0, views: 23 },
    category: "food-home-and-craft",
    poster: "paper-crane.png",
    renderPoster: true,
    createdAt: "2026-12-05T20:25:01Z",
    publishedAt: "2026-12-05T21:00:00Z",
    mine: {
      publication: {
        state: "published",
        license: { id: "by-sa", version: "4.0", credit: "VizMode" },
      },
      madeFrom: {
        title: "A crane in twelve folds",
        id: null,
        license: { id: "by-sa", version: "4.0", credit: "origamist42" },
      },
    },
  },
  {
    session: "20261206-103441-2c1a",
    slug: "how-an-owl-makes-a-pellet",
    reception: { up: 9, down: 0, views: 301 },
    category: "science",
    poster: "owl-pellet.png",
    renderPoster: true,
    createdAt: "2026-12-06T10:34:41Z",
    publishedAt: "2026-12-06T11:10:00Z",
    mine: { publication: { state: "published" } },
  },
];
