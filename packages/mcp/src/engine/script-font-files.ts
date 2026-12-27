/**
 * The service's side of the scripts' fonts binding (script-fonts.ts):
 * what the engine and exporter isolates fetch a script's font through,
 * from the service's static assets, and an asset of the catalog, from
 * R2.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import * as CatalogOps from "../catalog/catalog-ops.ts";
import type { ScriptFontsBinding } from "./script-fonts.ts";

/** What the binding serves: the scripts' fonts, and the player's chunks. */
const SERVED =
  /^\/(?:fonts\/Noto[A-Za-z]*-Regular\.(?:ttf|otf)|viewer\/lib\/[a-z][a-z0-9]*-[0-9a-f]{16}\.(?:bin|js))$/;

/**
 * The service's side of the binding, given to the engine and exporter
 * isolates as `env.FONTS` (isolates.ts). It reads only the files
 * SERVED names, so an isolate's code reaches nothing else through it.
 */
export class ScriptFontFiles
  extends WorkerEntrypoint<Env>
  implements ScriptFontsBinding
{
  async file(path: string): Promise<ArrayBuffer | null> {
    if (!SERVED.test(path) || this.env.ASSETS === undefined) {
      return null;
    }
    const res = await this.env.ASSETS.fetch(
      new URL(path, this.env.VIZMODE_ORIGIN).toString(),
    );
    if (res.status === 404) {
      await res.body?.cancel();
      return null;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`${path} could not be read (${res.status})`);
    }
    return res.arrayBuffer();
  }

  /** An asset version, by its file in the catalog (catalog-ops.ts). */
  asset(file: string): Promise<ArrayBuffer | null> {
    return CatalogOps.objectOf(this.env, file);
  }
}
