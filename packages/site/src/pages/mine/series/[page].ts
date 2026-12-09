/**
 * One of the person's series, by its page's id: the address its
 * owner's controls post to (islands/SeriesOwner.tsx and the dialogs it
 * opens, and islands/StoryMore.tsx's "Add to series…").
 *
 * - GET: to the series' one page; as JSON, the series as its owner sees
 *   it ({ok, series}), which a dialog asks for again after a change it
 *   made only in part; with `?publishing`, what publishing it would do
 *   to each of its stories ({ok, publishing}), for the publish sheet.
 * - POST, answered as JSON (SeriesOutcome, or a Deletion for `delete`);
 *   without script, back to the series' page, or to the Series tab once
 *   deleted. Only from this site's own pages (account.ts's fromThisSite):
 *   - `details`: its title, description, category and cover, each left
 *     as it is when not sent;
 *   - `add`: the stories (`story`, each once, in order) at its end, each
 *     taken out of any other series;
 *   - `remove`: the story (`story`) out of it;
 *   - `order`: every story of it (`story`), in the order wanted;
 *   - `share` and `unshare`: its link;
 *   - `share-stories`: shares by link those of its stories (`story`)
 *     that are private, so people with the series' link see them too;
 *   - `publish` (with a `category` to set first, if given): the series
 *     and its stories not yet published, under one `license` and
 *     `credit`, with `pictures` "yes" for the person's word on pictures
 *     from outside VizMode;
 *   - `unpublish`, with `stories` "yes" to take its stories out too;
 *   - `delete`: the series, never a story.
 *
 * The service has the last word on every one, and checks each series
 * and story is the person's own: anyone else's is answered as none.
 */

import type { APIRoute } from "astro";
import { fromThisSite } from "../../../account.ts";
import { isCategoryId } from "../../../contract/categories.ts";
import type { Deletion } from "../../../contract/contract.ts";
import type { LicenseId } from "../../../contract/licenses.ts";
import { isLicenseId } from "../../../contract/licenses.ts";
import type {
  SeriesChange,
  SeriesOutcome,
  SeriesService,
} from "../../../contract/series.ts";
import type { PublishingOutcome } from "../../../series-owner.ts";
import { siteEnv } from "../../../env.ts";
import { seriesOf, seriesPath } from "../../../series.ts";
import { signInUrl, visitorOf } from "../../../session.ts";
import { ServiceUnavailable, storiesOf } from "../../../stories.ts";
import { isPageId } from "../../../story-paths.ts";

export const prerender = false;

const HEADERS = { "cache-control": "no-store" };
const UNAVAILABLE =
  "VizMode's story service did not answer. Try again in a minute.";
const NOT_YOURS = "There is no such series among yours.";

function refused(...problems: string[]): SeriesOutcome {
  return { ok: false, problems };
}

function wantsJson(request: Request): boolean {
  return (request.headers.get("accept") ?? "").includes("application/json");
}

function signedOut(): Response {
  return Response.json(
    { ok: false, problems: ["Sign in again to change your series."] },
    { status: 401, headers: HEADERS },
  );
}

/** The series as its owner sees it, as an operation's answer. */
async function owned(
  service: SeriesService,
  personId: string,
  page: string,
): Promise<SeriesOutcome> {
  const view = await service.series(page, personId);
  return view?.access === "owner"
    ? { ok: true, series: view }
    : refused(NOT_YOURS);
}

export const GET: APIRoute = async ({ request, params, redirect }) => {
  const env = siteEnv();
  const page = params.page ?? "";
  const valid = isPageId(page);
  if (!wantsJson(request)) {
    return redirect(valid ? seriesPath(page) : "/mine/series", 302);
  }
  const visitor = await visitorOf(env, request);
  if (visitor === undefined) {
    return signedOut();
  }
  let outcome: SeriesOutcome | PublishingOutcome;
  try {
    if (!valid) {
      outcome = refused(NOT_YOURS);
    } else if (new URL(request.url).searchParams.has("publishing")) {
      const publishing = await seriesOf(env).seriesPublishing(
        visitor.personId,
        page,
      );
      outcome =
        publishing === null ? refused(NOT_YOURS) : { ok: true, publishing };
    } else {
      outcome = await owned(seriesOf(env), visitor.personId, page);
    }
  } catch (error) {
    if (!(error instanceof ServiceUnavailable)) {
      throw error;
    }
    outcome = refused(UNAVAILABLE);
  }
  return Response.json(outcome, { headers: HEADERS });
};

export const POST: APIRoute = async ({ request, params, redirect }) => {
  const env = siteEnv();
  if (!fromThisSite(request, env)) {
    return new Response("Cross-site posts are not accepted here.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8", ...HEADERS },
    });
  }
  const page = params.page ?? "";
  const valid = isPageId(page);
  const visitor = await visitorOf(env, request);
  if (visitor === undefined) {
    return wantsJson(request)
      ? signedOut()
      : redirect(signInUrl(env, valid ? seriesPath(page) : "/mine/series"));
  }
  const service = seriesOf(env);
  const personId = visitor.personId;
  const form = await request.formData();
  const action = form.get("action");
  const text = (field: string): string | undefined => {
    const v = form.get(field);
    return typeof v === "string" ? v : undefined;
  };
  const stories = form
    .getAll("story")
    .filter((s): s is string => typeof s === "string");

  /** Each story at the series' end, in order, until one is refused. */
  const add = async (): Promise<SeriesOutcome> => {
    if (stories.length === 0) {
      return refused("Choose the stories to add.");
    }
    let last: SeriesOutcome = refused(NOT_YOURS);
    for (const id of stories) {
      last = await service.placeStory(personId, id, page);
      if (!last.ok) {
        break;
      }
    }
    return last;
  };

  /** Takes the story out, if it is in this series. */
  const remove = async (): Promise<SeriesOutcome> => {
    const [id] = stories;
    if (id === undefined || stories.length !== 1) {
      return refused("Choose one story to take out.");
    }
    const was = await owned(service, personId, page);
    if (!was.ok) {
      return was;
    }
    if (!was.series.stories.some((s) => s.id === id)) {
      return refused("That story isn't in this series.");
    }
    const out = await service.placeStory(personId, id, null);
    return out.ok ? owned(service, personId, page) : out;
  };

  /** Shares by link each of these stories of the series that is private. */
  const shareStories = async (): Promise<SeriesOutcome> => {
    const was = await owned(service, personId, page);
    if (!was.ok) {
      return was;
    }
    const asked = new Set(stories);
    for (const s of was.series.stories) {
      if (s.id !== undefined && asked.has(s.id) && s.narrower === "private") {
        const shared = await storiesOf(env).share(personId, s.id);
        if (!shared.ok) {
          return refused(...shared.problems);
        }
      }
    }
    return owned(service, personId, page);
  };

  /** A change to its details: the fields sent, and only those; null for a shelf that is none. */
  const change = (): SeriesChange | null => {
    const category = text("category");
    if (category !== undefined && category !== "" && !isCategoryId(category)) {
      return null;
    }
    const title = text("title");
    const description = text("description");
    const cover = text("cover");
    return {
      ...(title === undefined ? {} : { title }),
      ...(description === undefined
        ? {}
        : { description: description.trim() === "" ? null : description }),
      ...(category === undefined || !isCategoryId(category)
        ? {}
        : { category }),
      ...(cover === undefined || cover === "" ? {} : { cover }),
    };
  };

  /**
   * Publishes it and its stories, its shelf set first where one is
   * given, under the license and credit chosen for them all.
   */
  const publish = async (): Promise<SeriesOutcome> => {
    const category = text("category");
    const license = text("license");
    if (category !== undefined && category !== "") {
      if (!isCategoryId(category)) {
        return refused("Choose one of the gallery's categories.");
      }
      const set = await service.updateSeries(personId, page, { category });
      if (!set.ok) {
        return set;
      }
    }
    // The service checks the license, after what refuses before it (a
    // work account).
    return service.publishSeries(personId, page, {
      license: (isLicenseId(license) ? license : "") as LicenseId,
      credit: text("credit") ?? "",
      pictures: text("pictures") === "yes",
    });
  };

  let outcome: SeriesOutcome | Deletion;
  try {
    if (!valid) {
      outcome = refused(NOT_YOURS);
    } else {
      switch (action) {
        case "details": {
          const c = change();
          outcome =
            c === null
              ? refused("Choose one of the gallery's categories.")
              : await service.updateSeries(personId, page, c);
          break;
        }
        case "add":
          outcome = await add();
          break;
        case "remove":
          outcome = await remove();
          break;
        case "order":
          outcome = await service.orderSeries(personId, page, stories);
          break;
        case "share":
          outcome = await service.shareSeries(personId, page, true);
          break;
        case "unshare":
          outcome = await service.shareSeries(personId, page, false);
          break;
        case "share-stories":
          outcome = await shareStories();
          break;
        case "publish":
          outcome = await publish();
          break;
        case "unpublish":
          outcome = await service.unpublishSeries(
            personId,
            page,
            text("stories") === "yes",
          );
          break;
        case "delete":
          outcome = await service.deleteSeries(personId, page);
          break;
        default:
          outcome = refused("That is not something this page can do.");
      }
    }
  } catch (error) {
    if (!(error instanceof ServiceUnavailable)) {
      throw error;
    }
    outcome = refused(UNAVAILABLE);
  }
  if (wantsJson(request)) {
    return Response.json(outcome, { headers: HEADERS });
  }
  if (action === "delete" && outcome.ok) {
    return redirect("/mine/series?deleted", 303);
  }
  return redirect(valid ? seriesPath(page) : "/mine/series", 303);
};
