/**
 * What VizMode shows people other than a story's author, kept by one
 * PublicDomain for everyone: share links (share/) and the gallery's
 * submissions (publication/). One object, since a share id or a
 * gallery id must be found without knowing whose story it names, and
 * the gallery is searched whole (the site's search.ts, in memory), as
 * it may be while it is small enough to hold.
 */

import type { Indexed } from "@vizmode/site/search";
import type { Env } from "../cloudflare.ts";

/** The one PublicDomain, by the name its namespace gives it. */
export const PUBLIC_NAME = "public";

interface PublicContext {
  readonly env: Env;
  readonly state: DurableObjectState;
  readonly storage: DurableObjectStorage;
  readonly sql: SqlStorage;
  /**
   * The published stories, made ready to search, while nothing has
   * changed them since; undefined until the gallery is next read.
   */
  gallery: readonly Indexed[] | undefined;
}

export type { PublicContext as Context };
